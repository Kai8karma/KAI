import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { runAutoCouncil } from "@/lib/autoCouncil";
import { AutoSchema } from "@/lib/council";
import { llmAvailable } from "@/lib/llm";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// JSON variant of the auto council (scripts, tests). The app uses /api/council/auto/stream.
export const POST = handle(async (req: Request) => {
  const ctx = await getCtx(req);
  if (!(await llmAvailable()).any) throw new HttpError(400, "AUTO_DISABLED", "Auto mode is off: no model reachable (no OPENROUTER_API_KEY, no free provider key, no Workers AI). Paste answers manually.");
  const body = await parseBody(req, AutoSchema);
  const session = await loadSession(ctx.db, body.session_id);
  assertOpen(session);
  return ok(await runAutoCouncil(ctx, session, body.seats));
});
