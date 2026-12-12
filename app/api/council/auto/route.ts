import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { AUTO_MAX_TOKENS, SEAT_MAX_TOKENS, AutoSchema, buildCouncilPrompt, buildSynthPrompt, MODELS, parseModelOutput, parseSynth, seatModel, SYNTH_MODEL, SYNTH_MODEL_MAX } from "@/lib/council";
import { fetchRepoSnapshot } from "@/lib/github";
import { decisionText, memoryBlock, mergeRecall, relatedDecisions } from "@/lib/graph";
import { embed } from "@/lib/embed";
import { chooseTools, formatEvidence, formatSourceCheck, searchQuery } from "@/lib/evidence";
import { checkSources, gatherEvidence } from "@/lib/tools";
import { routeAsk } from "@/lib/askRouter";
import { formatRepoContext } from "@/lib/repo";
import { callOpenRouter, errorText } from "@/lib/openrouter";
import { redactForFreeTier } from "@/lib/redact";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Auto mode: ask once, every seat answers in parallel through one OpenRouter key, then a synthesizer
// drafts the final answer and a stance per card. Votes it fills are suggestions (audited as auto, never
// overwrite a human vote); finalizing stays a human action. Prompts are always redacted before leaving.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new HttpError(400, "AUTO_DISABLED", "Auto mode is off: no OPENROUTER_API_KEY on the server. Paste answers manually.");
  const body = await parseBody(req, AutoSchema);
  const session = await loadSession(db, body.session_id);
  assertOpen(session);

  const mc = session.master_context_id ? await db.get("vault_items", session.master_context_id) : null;
  const tier = session.tier ?? "standard";
  // Knowledge graph recall: related past decisions (with outcomes) go into the prompt.
  const [edges, allSessions] = await Promise.all([db.list("kg_edges"), db.list("council_sessions")]);
  const sessions = allSessions.filter((x) => x.id !== session.id);
  // Meaning recall: embed the question, plus up to 10 older decisions that predate embeddings (backfill).
  const missing = sessions.filter((x) => x.status === "finalized" && x.final_answer && !x.embedding?.length).slice(0, 10);
  const vecs = await embed([session.question, ...missing.map(decisionText)]);
  if (vecs) for (const [i, m] of missing.entries()) if (vecs[i + 1]) { m.embedding = vecs[i + 1]; await db.update("council_sessions", m.id, { embedding: vecs[i + 1] }); }
  const memory = memoryBlock(mergeRecall(relatedDecisions({ question: session.question, repo: session.repo }, edges, sessions), vecs?.[0] ?? null, sessions));
  // Free research tools (Wikipedia, OpenAlex, Crossref, arXiv), chosen by the kind of question.
  const kind = routeAsk({ question: session.question, link: session.link, goal: session.goal, subs: null }).kind;
  const tools = chooseTools({ kind, goal: session.goal, question: session.question });
  const evidence = await gatherEvidence(tools, searchQuery(session.question));
  let repoContext: string | null = null;
  let repoError: string | undefined;
  if (session.repo) {
    try {
      repoContext = formatRepoContext(await fetchRepoSnapshot(session.repo));
    } catch (e) {
      repoError = errorText(e);
    }
  }
  const redaction = redactForFreeTier(buildCouncilPrompt({ question: session.question, link: session.link, goal: session.goal, masterContext: mc?.content ?? null, repo: session.repo, repoContext, memory: [memory, formatEvidence(evidence.items)].filter(Boolean).join("\n\n") || null }));
  const seats = [...new Set(body.seats)];
  const settled = await Promise.allSettled(seats.map((s) => callOpenRouter(key, seatModel(s, tier), redaction.text, SEAT_MAX_TOKENS[s] ?? AUTO_MAX_TOKENS)));

  let cost = 0;
  const results: Array<{ seat: string; ok: boolean; error?: string }> = [];
  for (const [i, r] of settled.entries()) {
    const seat = seats[i] ?? "claude";
    if (r.status === "rejected") {
      results.push({ seat, ok: false, error: errorText(r.reason) });
      continue;
    }
    cost += r.value.cost;
    const p = parseModelOutput(r.value.text);
    await db.insert("council_cards", {
      session_id: session.id,
      model: MODELS.find((m) => m.id === seat)?.model ?? seat,
      answer: p.answer,
      confidence: p.confidence,
      vote: null,
      dissent_reason: "",
      sources: p.sources,
      mode: "api",
      prompt_version: session.prompt_version,
      updated_at: new Date().toISOString(),
    });
    results.push({ seat, ok: true });
  }

  // Synthesis over every card in the session (auto + any pasted), once there are at least 2.
  const cards = (await db.list("council_cards", { session_id: session.id })).sort((a, b) => a.created_at.localeCompare(b.created_at));
  let synth: { ok: boolean; error?: string; votes?: number } = { ok: false, error: "Needs at least 2 answers" };
  if (cards.length >= 2) {
    try {
      const sourceCheck = formatSourceCheck(await checkSources(cards.flatMap((c) => c.sources)));
      const prompt = redactForFreeTier([buildSynthPrompt(session.question, cards), sourceCheck].filter(Boolean).join("\n\n")).text;
      const r = await callOpenRouter(key, tier === "max" ? SYNTH_MODEL_MAX : SYNTH_MODEL, prompt, 2000);
      cost += r.cost;
      const parsed = parseSynth(r.text, cards.map((c) => c.id));
      if (!parsed) throw new Error("Synthesizer reply was not valid JSON");
      let applied = 0;
      for (const v of parsed.votes) {
        const card = cards.find((c) => c.id === v.card_id);
        if (!card || card.vote) continue; // never overwrite a human vote
        await db.update("council_cards", card.id, { vote: v.vote, dissent_reason: v.reason, updated_at: new Date().toISOString() });
        await audit("council.vote", { session_id: session.id, card_id: card.id, model: card.model, from: null, to: v.vote, reason: v.reason || undefined, auto: true, by: tier === "max" ? SYNTH_MODEL_MAX : SYNTH_MODEL });
        applied++;
      }
      await db.update("council_sessions", session.id, { draft_final: parsed.final });
      synth = { ok: true, votes: applied };
    } catch (e) {
      synth = { ok: false, error: errorText(e) };
    }
  }

  const cost_usd = Math.round(cost * 10000) / 10000;
  await audit("council.auto", { session_id: session.id, seats, tier, models: seats.map((s) => seatModel(s, tier)), repo: session.repo ?? undefined, repo_error: repoError, memory: Boolean(memory), semantic: Boolean(vecs), tools: evidence.used, ok: results.filter((r) => r.ok).length, synth: synth.ok, cost_usd, redacted: redaction.count });
  return ok({ results, synth, cost_usd, tier, memory: Boolean(memory), semantic: Boolean(vecs), tools: evidence.used, repo: session.repo ? { ok: Boolean(repoContext), error: repoError } : null, redaction: { count: redaction.count } });
});
