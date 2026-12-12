import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { AffiliateUpsertSchema, affiliatesResponse } from "@/lib/affiliates";
import { outstanding } from "@/lib/money";
import type { Affiliate } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  return ok(affiliatesResponse(await db.list("affiliates")));
});

// Upsert. `received` is NOT accepted (schema has no such field) — use mark-received.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id, ...data } = await parseBody(req, AffiliateUpsertSchema);
  const before: Affiliate | null = id ? await db.get("affiliates", id) : null;
  if (id && !before) throw new HttpError(404, "NOT_FOUND", "Affiliate not found.");
  if (before && data.earned < before.received) throw new HttpError(400, "EARNED_BELOW_RECEIVED", "Earned can't be lower than what you already received.");
  if (outstanding(data.earned, before?.received ?? 0) > 0 && !data.blocker && data.threshold === null) {
    throw new HttpError(400, "BLOCKER_REQUIRED", "Set a Blocker (or the payout Threshold) while money is pending.");
  }
  if (before) {
    const row = await db.update("affiliates", before.id, data);
    const changed = Object.fromEntries(
      (Object.keys(data) as Array<keyof typeof data>).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(row[k])).map((k) => [k, { from: before[k], to: row[k] }]),
    );
    await audit("affiliate.update", { id: row.id, program: row.program, changed });
    return ok(row);
  }
  const row = await db.insert("affiliates", { ...data, received: 0 });
  await audit("affiliate.create", { id: row.id, program: row.program });
  return ok(row, 201);
});
