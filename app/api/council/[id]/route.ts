import { getCtx, handle, ok } from "@/lib/api";
import { sessionDetail } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db } = await getCtx(req);
  return ok(await sessionDetail(db, (await params).id));
});
