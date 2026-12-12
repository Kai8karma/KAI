import { getCtx, handle, ok, parseBody } from "@/lib/api";
import { ProfileSchema } from "@/lib/affiliates";
import { DbError } from "@/lib/db";
import { HttpError } from "@/lib/api";
import { profile } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  return ok(await profile(db));
});

export const POST = handle(async (req: Request) => {
  const { db, audit, actor } = await getCtx(req);
  const data = await parseBody(req, ProfileSchema);
  const me = await profile(db);
  try {
    const row = me ? await db.update("users", me.id, data) : await db.insert("users", { ...data, email: actor });
    await audit("profile.update", { username: row.username, public: row.profile_public });
    return ok(row);
  } catch (e) {
    if (e instanceof DbError) throw new HttpError(409, "USERNAME_TAKEN", "That username is taken or invalid.");
    throw e;
  }
});
