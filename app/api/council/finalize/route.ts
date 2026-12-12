import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { buildDissentLog, FinalizeSchema, MIN_MODELS_FOR_VOTE } from "@/lib/council";
import { assertOpen, sessionDetail } from "@/lib/server";
import { buildEdges } from "@/lib/graph";

export const dynamic = "force-dynamic";

// Every finalize writes the final answer + dissent log + an audit_logs row
// (who, what, prompt_version, timestamp, models used).
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, FinalizeSchema);
  const { session, cards } = await sessionDetail(db, body.session_id);
  assertOpen(session);

  if (body.outcome === "final") {
    if (cards.length < MIN_MODELS_FOR_VOTE) throw new HttpError(400, "NOT_ENOUGH_MODELS", `A Council needs at least ${MIN_MODELS_FOR_VOTE} cards.`, session.id);
    if (cards.some((c) => !c.vote)) throw new HttpError(400, "UNVOTED", "Vote on every card before finalizing.", session.id);
  }
  const dissent_log = buildDissentLog(cards, body.dissent_notes);
  const finalized_at = new Date().toISOString();
  const row = await db.update("council_sessions", session.id, {
    status: body.outcome === "final" ? "finalized" : "no_consensus",
    final_answer: body.outcome === "final" ? body.final : null,
    dissent_log,
    finalized_at,
  });
  // Knowledge graph: the decision joins memory (topics, sources, repo, seat votes) for future recall.
  const edges = body.outcome === "final" ? buildEdges(row, cards) : [];
  for (const e of edges) await db.insert("kg_edges", e);
  await audit("council.finalize", {
    session_id: session.id,
    code: session.code,
    outcome: body.outcome,
    prompt_version: session.prompt_version,
    models: cards.map((c) => c.model),
    votes: Object.fromEntries(cards.map((c) => [c.model, c.vote])),
    dissents: cards.filter((c) => c.vote === "Dissent").length,
    kg_edges: edges.length,
    at: finalized_at,
  });
  return ok(row);
});
