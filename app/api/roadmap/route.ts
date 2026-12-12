import { getCtx, handle, ok } from "@/lib/api";
import { parseRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";

// Board data: items in file order + the Council code and model cost behind each.
export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const repo = parseRepo(new URL(req.url).searchParams.get("repo"));
  const all = await db.list("roadmap_items");
  const items = all.filter((i) => !repo || i.repo === repo).sort((a, b) => a.repo.localeCompare(b.repo) || a.position - b.position);
  const ids = new Set(items.map((i) => i.session_id).filter(Boolean));
  const [sessions, logs] = await Promise.all([db.list("council_sessions"), db.list("audit_logs")]);
  const code = Object.fromEntries(sessions.filter((s) => ids.has(s.id)).map((s) => [s.id, s.code]));
  const cost: Record<string, number> = {};
  for (const l of logs) {
    const sid = l.payload_json.session_id as string | undefined;
    if (l.action === "council.auto" && sid && ids.has(sid)) cost[sid] = (cost[sid] ?? 0) + Number(l.payload_json.cost_usd ?? 0);
  }
  return ok({ repos: [...new Set(all.map((i) => i.repo))], items: items.map((i) => ({ ...i, code: i.session_id ? (code[i.session_id] ?? null) : null, cost_usd: i.session_id ? (cost[i.session_id] ?? 0) : 0 })) });
});
