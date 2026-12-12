import { getCtx, handle, ok, parseBody } from "@/lib/api";
import { flagsFor, ImageRequestSchema, routeImage } from "@/lib/imageRouter";
import { subForModel } from "@/lib/mesh";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const items = await db.list("images");
  return ok({ images: items.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
});

// Records an image job: the router picks the model; you generate it in that app and paste the URL.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, ImageRequestSchema);
  const gpt = subForModel("chatgpt", await db.list("subscriptions"));
  const route = routeImage(flagsFor(body.need), gpt ? { image_capability: gpt.image_capability, thinking_images: gpt.thinking_images, label: [gpt.plan, gpt.model].filter(Boolean).join(" · ") } : null);
  const row = await db.insert("images", { ...body, model: route.model });
  await audit("image.request", { id: row.id, need: body.need, model: route.model, council_session_id: body.council_session_id });
  return ok({ ...row, why: route.why }, 201);
});
