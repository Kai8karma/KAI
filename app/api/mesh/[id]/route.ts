import { getCtx, handle, HttpError, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export const DELETE = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, audit } = await getCtx(req);
  const { id } = await params;
  const row = await db.get("subscriptions", id);
  if (!row) throw new HttpError(404, "NOT_FOUND", "Subscription not found.");
  for (const s of await db.list("subscriptions", { duplicate_of: id })) await db.update("subscriptions", s.id, { duplicate_of: null });
  await db.remove("subscriptions", id);
  await audit("mesh.delete", { id, name: row.name });
  return ok({ deleted: id });
});
