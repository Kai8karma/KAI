import { getCtx, handle, ok } from "@/lib/api";
import { refreshNews } from "@/lib/newsServer";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const r = await refreshNews(db);
  await audit("news.refresh", { added: r.added, pruned: r.pruned, digested: r.digested, failed_sources: r.sources.filter((s) => !s.ok).map((s) => s.id) });
  return ok(r);
});
