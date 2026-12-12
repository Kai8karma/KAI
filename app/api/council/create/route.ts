import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { CreateSessionSchema, PROMPT_VERSION } from "@/lib/council";
import { nextSessionCode } from "@/lib/server";
import { routeAsk } from "@/lib/askRouter";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, CreateSessionSchema);
  let mcId = body.master_context_id ?? null;
  if (mcId && !(await db.get("vault_items", mcId))) throw new HttpError(400, "BAD_CONTEXT", "Master context not found.");
  if (body.master_context_id === undefined) mcId = (await db.list("vault_items", { type: "master_context" }))[0]?.id ?? null;

  const session = await db.insert("council_sessions", {
    code: await nextSessionCode(db),
    question: body.question,
    link: body.link ?? null,
    goal: body.goal,
    master_context_id: mcId,
    prompt_version: PROMPT_VERSION,
    status: "open",
    final_answer: null,
    draft_final: null,
    dissent_log: "",
    finalized_at: null,
  });
  const ask = routeAsk({ question: body.question, link: body.link ?? null, goal: body.goal, subs: await db.list("subscriptions") });
  await audit("council.create", { session_id: session.id, code: session.code, goal: session.goal, prompt_version: PROMPT_VERSION, suggested_seats: ask.seats, route: ask.kind });
  return ok({ session_id: session.id, code: session.code }, 201);
});
