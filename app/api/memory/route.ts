import { getCtx, handle, ok } from "@/lib/api";
import { seatScores } from "@/lib/calibration";

export const dynamic = "force-dynamic";

// Memory overview: knowledge-graph size, top topics and repos, seat track record (RSI).
export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const [edges, sessions, cards] = await Promise.all([db.list("kg_edges"), db.list("council_sessions"), db.list("council_cards")]);
  const count = (rel: string) => {
    const m = new Map<string, number>();
    for (const e of edges) if (e.rel === rel) m.set(e.dst, (m.get(e.dst) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([key, n]) => ({ key, n }));
  };
  return ok({
    decisions: new Set(edges.map((e) => e.session_id)).size,
    edges: edges.length,
    judged: sessions.filter((s) => s.outcome).length,
    topics: count("about"),
    repos: count("targets"),
    scores: Object.values(seatScores(sessions, cards)).sort((a, b) => b.score - a.score),
  });
});
