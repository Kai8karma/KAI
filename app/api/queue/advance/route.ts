import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { nextQueueStatus, QueueAdvanceSchema } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

// Draft → Approved → Scheduled → Published. Each step is a human tap.
// "Published" records that YOU posted it — the app never posts, pays or sends.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id } = await parseBody(req, QueueAdvanceSchema);
  const item = await db.get("publish_queue", id);
  if (!item) throw new HttpError(404, "NOT_FOUND", "Queue item not found.");
  const next = nextQueueStatus(item.status);
  if (!next) throw new HttpError(400, "ALREADY_PUBLISHED", "Already marked Published.");
  if (next === "Approved" && !item.content.trim()) throw new HttpError(400, "EMPTY", "Add content before approving.");
  const row = await db.update("publish_queue", id, { status: next, updated_at: new Date().toISOString() });
  await audit("queue.advance", { id, from: item.status, to: next });
  return ok(row);
});
