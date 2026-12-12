import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { canonicalBrief, retrieveStatus, RunActionSchema, runStatus, suggestAffiliate } from "@/lib/pipeline";
import { routeLink } from "@/lib/router";
import { nextSessionCode } from "@/lib/server";
import type { Db } from "@/lib/db";
import type { PipelineRun, RunStage } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Council stage turns done only when its linked session is finalized. */
async function syncCouncil(db: Db, run: PipelineRun): Promise<void> {
  const o = run.output_json;
  const st = o.stages.find((s) => s.id === "council");
  if (!st || !o.council_session_id || st.status === "done") return;
  const s = await db.get("council_sessions", o.council_session_id);
  if (s?.status === "finalized") Object.assign(st, { status: "done", reason: "" });
  else if (s?.status === "no_consensus") Object.assign(st, { status: "blocked", reason: "Council: no consensus — ask a follow-up." });
}

async function load(req: Request, id: string) {
  const ctx = await getCtx(req);
  const run = await ctx.db.get("pipeline_runs", id);
  if (!run) throw new HttpError(404, "NOT_FOUND", "Run not found.");
  const pipeline = await ctx.db.get("pipelines", run.pipeline_id);
  return { ...ctx, run, pipeline };
}

export const GET = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, run, pipeline } = await load(req, (await params).id);
  await syncCouncil(db, run);
  return ok({ run: { ...run, status: runStatus(run.output_json.stages) }, pipeline });
});

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, audit, run, pipeline } = await load(req, (await params).id);
  const body = await parseBody(req, RunActionSchema);
  const o = run.output_json;
  const stage = (id: string): RunStage => {
    const s = o.stages.find((x) => x.id === id);
    if (!s) throw new HttpError(400, "BAD_STAGE", `No stage "${id}" in this pipeline.`);
    return s;
  };
  const refreshRetrieve = () => {
    const r = o.stages.find((s) => s.id === "retrieve");
    if (r) Object.assign(r, retrieveStatus(o.sources));
  };
  const now = new Date().toISOString();

  switch (body.action) {
    case "paste_source": {
      const s = o.sources[body.index];
      if (!s) throw new HttpError(400, "BAD_SOURCE", "Source not found.");
      s.pasted = body.text;
      refreshRetrieve();
      break;
    }
    case "set_no_captions": {
      const s = o.sources[body.index];
      if (!s) throw new HttpError(400, "BAD_SOURCE", "Source not found.");
      o.sources[body.index] = { ...routeLink(s.url, body.value), pasted: s.pasted };
      refreshRetrieve();
      break;
    }
    case "stage_notes":
      stage(body.stage).notes = body.notes;
      break;
    case "stage_done": {
      const s = stage(body.stage);
      if (s.id === "retrieve" && retrieveStatus(o.sources).status !== "done") throw new HttpError(400, "SOURCES_MISSING", "Paste text for every source first.");
      if (s.id === "council") throw new HttpError(400, "COUNCIL_GATED", "Council completes when its session is finalized.");
      Object.assign(s, { status: "done", reason: "" });
      break;
    }
    case "stage_blocked":
      Object.assign(stage(body.stage), { status: "blocked", reason: body.reason });
      break;
    case "start_council": {
      if (o.council_session_id) throw new HttpError(409, "COUNCIL_EXISTS", "Council already started for this run.");
      const extract = o.stages.find((s) => s.id === "transcribe");
      const question = o.idea
        ? `# ${o.title}\n\n## Idea\n${o.idea}\n\nRefine this into a buildable v1 spec. Flag risks.`
        : canonicalBrief(o.title, o.sources, extract?.notes ?? "");
      const mc = (await db.list("vault_items", { type: "master_context" }))[0];
      const session = await db.insert("council_sessions", {
        code: await nextSessionCode(db),
        question: question.slice(0, 20000),
        link: run.input_link,
        goal: pipeline?.type === "research" ? "Research" : pipeline?.type === "build" ? "Build" : "Repurpose",
        master_context_id: mc?.id ?? null,
        prompt_version: "v1",
        status: "open",
        final_answer: null,
        dissent_log: "",
        finalized_at: null,
      });
      o.council_session_id = session.id;
      Object.assign(stage("council"), { status: "waiting", reason: "Waiting for Council votes + your final answer." });
      await audit("council.create", { session_id: session.id, code: session.code, from_run: run.id });
      break;
    }
    case "add_to_queue": {
      const program = suggestAffiliate(body.content);
      const link = program ? (await db.list("affiliates")).find((a) => a.program === program && a.link)?.link ?? null : null;
      const item = await db.insert("publish_queue", {
        title: `${o.title} — ${body.kind.replace(/_/g, " ")}`,
        kind: body.kind,
        content: body.content,
        status: "Draft",
        affiliate_link: link, // suggestion only; you can remove it before approving
        source: "pipeline",
        source_id: run.id,
        scheduled_for: null,
        updated_at: now,
      });
      o.queue_item_ids.push(item.id);
      await audit("queue.add", { queue_id: item.id, from: "pipeline", run_id: run.id, affiliate: program });
      break;
    }
    case "save_to_vault": {
      const [final, queue] = await Promise.all([
        o.council_session_id ? db.get("council_sessions", o.council_session_id) : Promise.resolve(null),
        db.list("publish_queue", { source_id: run.id }),
      ]);
      const v = await db.insert("vault_items", {
        title: `${pipeline?.name ?? "Pipeline"} — ${o.title}`,
        type: "pipeline",
        content: [
          `# ${o.title}`,
          `Pipeline: ${pipeline?.name ?? run.pipeline_id}`,
          "## Sources",
          ...o.sources.map((s) => `- ${s.type} via ${s.provider}: ${s.url}`),
          final?.final_answer ? `## Council final\n${final.final_answer.summary}\n\n### Dissent log\n${final.dissent_log}` : "## Council final\n(not finalized)",
          "## Assets",
          ...queue.map((q) => `### ${q.kind} — ${q.status}\n${q.affiliate_link ? `Affiliate: ${q.affiliate_link}\n` : ""}\n${q.content}`),
        ].join("\n\n"),
        tags: ["pipeline", pipeline?.type ?? "custom"],
        source_link: run.input_link,
        council_session_id: o.council_session_id,
        model_tag: "all",
        updated_at: now,
      });
      await audit("pipeline.save_to_vault", { run_id: run.id, vault_id: v.id });
      return ok({ vault_id: v.id });
    }
  }

  await syncCouncil(db, run);
  const saved = await db.update("pipeline_runs", run.id, { output_json: o, status: runStatus(o.stages), updated_at: now });
  await audit(`pipeline.${body.action}`, { run_id: run.id });
  return ok({ run: saved, pipeline });
});
