import { getCtx, handle, ok, parseBody } from "@/lib/api";
import { AddCardSchema, parseModelOutput, PROMPT_VERSION } from "@/lib/council";
import { assertOpen, loadSession } from "@/lib/server";

export const dynamic = "force-dynamic";

// Manual mode: paste a model's answer → new Council Card.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, AddCardSchema);
  const session = await loadSession(db, body.session_id);
  assertOpen(session);
  const parsed = parseModelOutput(body.answer);
  const now = new Date().toISOString();
  const card = await db.insert("council_cards", {
    session_id: session.id,
    model: body.model,
    answer: parsed.answer,
    confidence: body.confidence ?? parsed.confidence,
    vote: null,
    dissent_reason: "",
    sources: body.sources ?? parsed.sources,
    mode: "manual",
    prompt_version: session.prompt_version || PROMPT_VERSION,
    updated_at: now,
  });
  await audit("council.add_card", { session_id: session.id, card_id: card.id, model: card.model });
  return ok(card, 201);
});
