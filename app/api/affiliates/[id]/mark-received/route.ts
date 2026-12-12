import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { MarkReceivedSchema } from "@/lib/affiliates";
import { outstanding, sum } from "@/lib/money";

export const dynamic = "force-dynamic";

// The ONLY way Received increases: explicit amount + date + method, written to earnings + audit_logs.
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, MarkReceivedSchema);
  const a = await db.get("affiliates", (await params).id);
  if (!a) throw new HttpError(404, "NOT_FOUND", "Affiliate not found.");
  // Fail-closed: can't receive more than is pending (a typo must not inflate Received).
  const left = outstanding(a.earned, a.received);
  if (body.amount > left) throw new HttpError(400, "OVER_EARNED", `Only $${left.toFixed(2)} is pending. Update Earned first if more was paid.`);
  const received = sum([a.received, body.amount]);
  const row = await db.update("affiliates", a.id, { received, payout_method: a.payout_method ?? body.method });
  const ev = await db.insert("earnings", { program_id: a.id, amount: body.amount, type: "received", date: body.date, method: body.method, note: body.note || "Marked received" });
  await audit("earnings.mark_received", { program: a.program, amount: body.amount, method: body.method, date: body.date, received: { from: a.received, to: received }, event_id: ev.id });
  return ok({ affiliate: row, event_id: ev.id });
});
