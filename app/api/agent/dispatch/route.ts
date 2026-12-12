import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { DispatchSchema } from "@/lib/council";
import { dispatchAgent } from "@/lib/github";
import { loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";

const plan = (f: { title: string; summary: string; risks: string; next_steps: string }) =>
  [`# ${f.title}`, f.summary, f.next_steps ? `## Next steps\n${f.next_steps}` : "", f.risks ? `## Risks to respect\n${f.risks}` : ""].filter(Boolean).join("\n\n").slice(0, 60000);

// Executor: a finalized decision with a target repo → that repo's kai-agent workflow → Claude Code → DRAFT PR.
// Your tap here is the approval; the PR still needs your review and merge.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, DispatchSchema);
  const s = await loadSession(db, body.session_id);
  if (s.status !== "finalized" || !s.final_answer) throw new HttpError(409, "NOT_FINALIZED", "Finalize the decision first.", s.id);
  if (!s.repo) throw new HttpError(400, "NO_REPO", "This council has no target repo.", s.id);
  if (!/^COUNCIL-\d{4}-\d{2}-\d{2}-\d{3}$/.test(s.code)) throw new HttpError(400, "BAD_CODE", "Unexpected session code.", s.id);
  let url: string;
  try {
    url = await dispatchAgent(s.repo, { task: plan(s.final_answer), session: s.code });
  } catch (e) {
    throw new HttpError(400, "AGENT_FAILED", e instanceof Error ? e.message : "Dispatch failed", s.id);
  }
  const agent_run = { status: "dispatched" as const, at: new Date().toISOString(), url };
  await db.update("council_sessions", s.id, { agent_run });
  await audit("agent.dispatch", { session_id: s.id, code: s.code, repo: s.repo, url });
  return ok({ url });
});
