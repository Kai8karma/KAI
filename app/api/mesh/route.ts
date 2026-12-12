import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { findDuplicates, meshTotals, roi, SubscriptionSchema, usesFor } from "@/lib/mesh";
import { profile } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const [subs, cards, images, me] = await Promise.all([db.list("subscriptions"), db.list("council_cards"), db.list("images"), profile(db)]);
  const imageModels = images.map((i) => i.model);
  return ok({
    subscriptions: subs.map((s) => {
      const uses = usesFor(s, cards, imageModels);
      return { ...s, uses, roi: roi(s.cost_monthly, uses, s.currency) };
    }),
    totals: meshTotals(subs, me?.ai_budget ?? 200),
    duplicates: findDuplicates(subs),
  });
});

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id, ...data } = await parseBody(req, SubscriptionSchema);
  if (data.duplicate_of && data.duplicate_of === id) throw new HttpError(400, "SELF_DUPLICATE", "A subscription can't duplicate itself.");
  if (id) {
    const before = await db.get("subscriptions", id);
    if (!before) throw new HttpError(404, "NOT_FOUND", "Subscription not found.");
    const row = await db.update("subscriptions", id, data);
    await audit("mesh.update", { id, name: row.name, status: { from: before.status, to: row.status }, cost: { from: before.cost_monthly, to: row.cost_monthly } });
    return ok(row);
  }
  const row = await db.insert("subscriptions", data);
  await audit("mesh.create", { id: row.id, name: row.name });
  return ok(row, 201);
});
