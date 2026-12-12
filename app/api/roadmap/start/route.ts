import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { StartItemSchema } from "@/lib/roadmap";
import { loadItem, startItem } from "@/lib/roadmapServer";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, StartItemSchema);
  const it = await loadItem(db, body.item_id);
  if (it.session_id) return ok({ session_id: it.session_id });
  if (it.status === "done") throw new HttpError(409, "DONE", "This item is already done.");
  const session = await startItem(db, it, body.tier);
  await audit("roadmap.start", { item_id: it.id, repo: it.repo, title: it.title, session_id: session.id, code: session.code, tier: body.tier });
  return ok({ session_id: session.id }, 201);
});
