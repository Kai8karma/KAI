import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { VoteSchema } from "@/lib/council";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";

// One current vote per card; every vote (and change) is kept in audit_logs.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, VoteSchema);
  const card = await db.get("council_cards", body.card_id);
  if (!card) throw new HttpError(404, "NOT_FOUND", "Card not found.");
  assertOpen(await loadSession(db, card.session_id));
  const row = await db.update("council_cards", card.id, {
    vote: body.vote,
    dissent_reason: body.vote === "Dissent" ? body.dissent_reason : "",
    updated_at: new Date().toISOString(),
  });
  await audit("council.vote", { session_id: card.session_id, card_id: card.id, model: card.model, from: card.vote, to: body.vote, reason: body.dissent_reason || undefined });
  return ok(row);
});
