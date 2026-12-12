import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { QueueUpsertSchema } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const items = await db.list("publish_queue");
  return ok({ items: items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) });
});

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id, ...data } = await parseBody(req, QueueUpsertSchema);
  const updated_at = new Date().toISOString();
  if (id) {
    const before = await db.get("publish_queue", id);
    if (!before) throw new HttpError(404, "NOT_FOUND", "Queue item not found.");
    if (before.status === "Published") throw new HttpError(409, "PUBLISHED", "Published items are locked.");
    const row = await db.update("publish_queue", id, { ...data, updated_at });
    await audit("queue.update", { id });
    return ok(row);
  }
  const row = await db.insert("publish_queue", { ...data, status: "Draft", source: "manual", source_id: null, updated_at });
  await audit("queue.add", { id: row.id, from: "manual" });
  return ok(row, 201);
});
