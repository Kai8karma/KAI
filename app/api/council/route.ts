import { getCtx, handle, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const [sessions, cards] = await Promise.all([db.list("council_sessions"), db.list("council_cards")]);
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(c.session_id, (counts.get(c.session_id) ?? 0) + 1);
  return ok({
    sessions: sessions.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((s) => ({ ...s, card_count: counts.get(s.id) ?? 0 })),
  });
});
