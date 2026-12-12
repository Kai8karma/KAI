import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { CreateSessionSchema, PROMPT_VERSION } from "@/lib/council";
import { createSession } from "@/lib/server";
import { routeAsk } from "@/lib/askRouter";
import { parseRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, CreateSessionSchema);
  const repo = body.repo ? parseRepo(body.repo) : null;
  if (body.repo && !repo) throw new HttpError(400, "BAD_REPO", "Repo must be owner/name or a github.com link.");
  const session = await createSession(db, { question: body.question, link: body.link ?? null, goal: body.goal, master_context_id: body.master_context_id, repo, tier: body.tier });
  const ask = routeAsk({ question: body.question, link: body.link ?? null, goal: body.goal, subs: await db.list("subscriptions") });
  await audit("council.create", { session_id: session.id, code: session.code, goal: session.goal, prompt_version: PROMPT_VERSION, suggested_seats: ask.seats, route: ask.kind, repo, tier: body.tier });
  return ok({ session_id: session.id, code: session.code }, 201);
});
