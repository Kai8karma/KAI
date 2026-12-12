import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { buildCouncilPrompt, FanoutSchema, isAllowedModelId, parseModelOutput } from "@/lib/council";
import { redactForFreeTier } from "@/lib/redact";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

async function callModel(key: string, model: string, prompt: string): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "KAI Council Mesh" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Rate limited (free tier)" : `HTTP ${res.status}`);
  const json = (await res.json()) as OpenRouterResponse;
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty response");
  return text;
}

// API mode: fan out to 2+ OpenRouter :free models in parallel. Key is server-side only.
// Free models may train on prompts, so the prompt is ALWAYS redacted here (authoritative pass).
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new HttpError(400, "FANOUT_DISABLED", "API mode is off (no OPENROUTER_API_KEY). Use manual mode.");
  const body = await parseBody(req, FanoutSchema);
  const session = await loadSession(db, body.session_id);
  assertOpen(session);
  const bad = body.models.filter((m) => !isAllowedModelId(m));
  if (bad.length) throw new HttpError(400, "MODEL_NOT_ALLOWED", `Not an allowed model: ${bad.join(", ")}`, session.id);

  const mc = session.master_context_id ? await db.get("vault_items", session.master_context_id) : null;
  const redaction = redactForFreeTier(buildCouncilPrompt({ question: session.question, link: session.link, goal: session.goal, masterContext: mc?.content ?? null }));
  const settled = await Promise.allSettled(body.models.map((m) => callModel(key, m, redaction.text)));
  const results: Array<{ model: string; ok: boolean; card_id?: string; error?: string }> = [];
  for (const [i, r] of settled.entries()) {
    const model = body.models[i] ?? "unknown";
    if (r.status === "fulfilled") {
      const p = parseModelOutput(r.value);
      const card = await db.insert("council_cards", {
        session_id: session.id,
        model,
        answer: p.answer,
        confidence: p.confidence,
        vote: null,
        dissent_reason: "",
        sources: p.sources,
        mode: "api",
        prompt_version: session.prompt_version,
        updated_at: new Date().toISOString(),
      });
      results.push({ model, ok: true, card_id: card.id });
    } else {
      const msg = r.reason instanceof Error ? (r.reason.name === "TimeoutError" ? "Timed out (60s)" : r.reason.message) : "Model call failed";
      results.push({ model, ok: false, error: msg });
    }
  }
  await audit("council.fanout", { session_id: session.id, models: body.models, ok: results.filter((r) => r.ok).length, redacted: redaction.count });
  return ok({ results, redaction: { count: redaction.count, byKind: redaction.byKind } });
});
