import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { buildCustomPipeline, CustomPipelineSchema } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

// Custom Builder: plain language → pipeline JSON {id, name, steps[], triggers, outputs}.
// approve=false returns the JSON for review; approve=true saves it. Rule-based (no LLM, $0).
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, CustomPipelineSchema);
  const r = buildCustomPipeline(body.text);
  if ("error" in r) throw new HttpError(400, "CANT_PARSE", r.error);
  if (!body.approve) return ok({ def: r.def, saved: false });
  const p = await db.insert("pipelines", { name: r.def.name, type: "custom", steps_json: r.def, status: "active", last_run: null });
  await audit("pipeline.custom_create", { pipeline_id: p.id, def: r.def });
  return ok({ def: r.def, saved: true, pipeline: p }, 201);
});
