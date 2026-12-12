import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { RevertReceivedSchema, revertibleReceived } from "@/lib/affiliates";
import { sub } from "@/lib/money";

export const dynamic = "force-dynamic";

// Undo a mistaken Mark Received. History is kept: a negative row "Reversal of <id>" + audit entry.
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, RevertReceivedSchema);
  const a = await db.get("affiliates", (await params).id);
  if (!a) throw new HttpError(404, "NOT_FOUND", "Affiliate not found.");
  const target = revertibleReceived(await db.list("earnings", { program_id: a.id })).find((e) => e.id === body.event_id);
  if (!target) throw new HttpError(400, "NOT_REVERTIBLE", "That Received entry can't be reverted.");
  const received = Math.max(0, sub(a.received, target.amount));
  const row = await db.update("affiliates", a.id, { received });
  const ev = await db.insert("earnings", {
    program_id: a.id,
    amount: -target.amount,
    type: "received",
    date: new Date().toISOString().slice(0, 10),
    method: target.method,
    note: `Reversal of ${target.id}: ${body.reason}`,
  });
  await audit("earnings.revert_received", { program: a.program, reverted: target.id, amount: target.amount, reason: body.reason, received: { from: a.received, to: received } });
  return ok({ affiliate: row, event_id: ev.id });
});
