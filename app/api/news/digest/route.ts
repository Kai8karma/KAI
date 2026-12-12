import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { NewsDigestSchema } from "@/lib/news";
import { digestItem } from "@/lib/newsServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// "How do I use this in production?" for one item, on demand, on a free model.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { id } = await parseBody(req, NewsDigestSchema);
  const item = await db.get("news_items", id);
  if (!item) throw new HttpError(404, "NOT_FOUND", "News item not found.");
  let row;
  try {
    row = await digestItem(db, item);
  } catch (e) {
    throw new HttpError(400, "DIGEST_FAILED", e instanceof Error ? e.message : "Digest failed");
  }
  await audit("news.digest", { id, title: item.title, production: row.digest?.production });
  return ok(row);
});
