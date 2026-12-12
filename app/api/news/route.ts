import { getCtx, handle, ok } from "@/lib/api";
import { NEWS_SOURCES, NEWS_STALE_MS, rank } from "@/lib/news";

export const dynamic = "force-dynamic";

// Ranked feed with optional topic/kind filters, plus whether a refresh is due (> 6h since the newest pull).
export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const q = new URL(req.url).searchParams;
  const topic = q.get("topic");
  const kind = q.get("kind");
  const all = await db.list("news_items");
  const last = all.reduce((m, i) => (i.created_at > m ? i.created_at : m), "");
  const items = rank(all.filter((i) => (!topic || i.topics.includes(topic)) && (!kind || i.kind === kind))).slice(0, 80);
  return ok({ items, total: all.length, last_refreshed: last || null, stale: !last || Date.now() - Date.parse(last) > NEWS_STALE_MS, sources: NEWS_SOURCES.map((s) => ({ id: s.id, label: s.label })) });
});
