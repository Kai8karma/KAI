import { getCtx, handle, ok } from "@/lib/api";
import { affiliatesResponse, monthlySeries } from "@/lib/affiliates";

export const dynamic = "force-dynamic";

// Read-only. Received changes only via POST /api/affiliates/:id/mark-received.
export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const [rows, events] = await Promise.all([db.list("affiliates"), db.list("earnings")]);
  return ok({ ...affiliatesResponse(rows), events: events.sort((a, b) => b.created_at.localeCompare(a.created_at)), monthly: monthlySeries(events) });
});
