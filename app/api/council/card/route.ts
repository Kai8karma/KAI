import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { UpdateCardSchema } from "@/lib/council";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";

// Edit a card's answer / confidence / sources (answers are editable per spec).
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const { card_id, ...patch } = await parseBody(req, UpdateCardSchema);
  const card = await db.get("council_cards", card_id);
  if (!card) throw new HttpError(404, "NOT_FOUND", "Card not found.");
  assertOpen(await loadSession(db, card.session_id));
  const row = await db.update("council_cards", card_id, { ...patch, updated_at: new Date().toISOString() });
  await audit("council.edit_card", { card_id, fields: Object.keys(patch) });
  return ok(row);
});
