import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { OutcomeSchema } from "@/lib/council";
import { loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";

// RSI data loop: you say whether a finalized decision worked. Seat scores and memory read this.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, OutcomeSchema);
  const s = await loadSession(db, body.session_id);
  if (s.status !== "finalized") throw new HttpError(409, "NOT_FINALIZED", "Only finalized decisions can have an outcome.", s.id);
  const row = await db.update("council_sessions", s.id, { outcome: body.outcome });
  await audit("council.outcome", { session_id: s.id, code: s.code, from: s.outcome ?? null, to: body.outcome });
  return ok(row);
});
