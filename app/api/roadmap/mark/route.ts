import { getCtx, handle, ok, parseBody } from "@/lib/api";
import { MarkItemSchema } from "@/lib/roadmap";
import { loadItem } from "@/lib/roadmapServer";

export const dynamic = "force-dynamic";

// Manual override: mark a human item done after you've executed the plan, or reopen an item.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, MarkItemSchema);
  const it = await loadItem(db, body.item_id);
  const row = await db.update("roadmap_items", it.id, body.status === "todo" ? { status: "todo", session_id: null, pr_url: null, updated_at: new Date().toISOString() } : { status: "done", updated_at: new Date().toISOString() });
  await audit("roadmap.mark", { item_id: it.id, repo: it.repo, title: it.title, from: it.status, to: body.status });
  return ok(row);
});
