import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { CreateRunSchema, initialStages, runStatus } from "@/lib/pipeline";
import { routeLink } from "@/lib/router";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const { db } = await getCtx(req);
  const [pipelines, runs] = await Promise.all([db.list("pipelines"), db.list("pipeline_runs")]);
  return ok({ pipelines, runs: runs.sort((a, b) => b.created_at.localeCompare(a.created_at)) });
});

// Start a run.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, CreateRunSchema);
  const p = await db.get("pipelines", body.pipeline_id);
  if (!p) throw new HttpError(404, "NOT_FOUND", "Pipeline not found.");
  const def = p.steps_json;
  if (body.links.length < def.min_links || body.links.length > def.max_links) {
    throw new HttpError(400, "BAD_LINKS", def.max_links === 0 ? "This pipeline takes an idea, not links." : `This pipeline takes ${def.min_links}–${def.max_links} link(s).`);
  }
  if (def.max_links === 0 && !body.idea) throw new HttpError(400, "IDEA_REQUIRED", "Describe the idea (max 5 lines).");
  const noCap = new Set(body.no_captions);
  const sources = body.links.map((u) => routeLink(u, noCap.has(u)));
  const stages = initialStages(def, sources);
  const intake = stages.find((s) => s.id === "intake");
  if (intake && body.idea) intake.notes = body.idea;
  const now = new Date().toISOString();
  const run = await db.insert("pipeline_runs", {
    pipeline_id: p.id,
    input_link: body.links[0] ?? null,
    output_json: { title: body.title, idea: body.idea, sources, stages, council_session_id: null, queue_item_ids: [] },
    status: runStatus(stages),
    updated_at: now,
  });
  await db.update("pipelines", p.id, { last_run: now });
  await audit("pipeline.run", { run_id: run.id, pipeline: p.name, sources: sources.map((s) => `${s.type}→${s.provider}`) });
  return ok(run, 201);
});
