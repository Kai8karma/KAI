"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { routeLink } from "@/lib/router";
import { useUi } from "@/lib/store";
import type { Pipeline, PipelineDef, PipelineRun } from "@/lib/types";
import { PipelineCard, StageDot } from "@/components/PipelineCard";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, PageHeader, Textarea } from "@/components/ui";
import { PublishQueue } from "./PublishQueue";
import { RoadmapBoard } from "@/components/RoadmapBoard";
import { RunView } from "./RunView";

interface ListResponse {
  pipelines: Pipeline[];
  runs: PipelineRun[];
}

function Inner() {
  const run = useSearchParams().get("run");
  return run ? <RunView id={run} /> : <Overview />;
}

export default function PipelinesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}

function Overview() {
  const q = useQuery({ queryKey: ["pipelines"], queryFn: () => api<ListResponse>("/api/pipelines") });
  const [pick, setPick] = useState<Pipeline | null>(null);
  const runs = q.data?.runs ?? [];
  return (
    <>
      <PageHeader title="Pipelines" sub="Intake → Retrieve → Extract → Council → Create → Publish. No auto-post, no auto-pay, no auto-send." />
      {q.isLoading && <Loading />}
      <ErrorNote error={q.error} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {q.data?.pipelines.map((p) => (
          <PipelineCard key={p.id} p={p} runs={runs.filter((r) => r.pipeline_id === p.id)} onRun={() => setPick(p)} />
        ))}
      </div>
      {pick && <NewRun pipeline={pick} onClose={() => setPick(null)} />}
      <RoadmapBoard />
      <CustomBuilder />
      {runs.length > 0 && (
        <section className="mt-6 space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Runs</h2>
          {runs.map((r) => (
            <Link key={r.id} href={`/pipelines?run=${r.id}`} className="flex items-center gap-3 rounded-card border border-line bg-card p-4">
              <span className="min-w-0 flex-1 truncate font-semibold">{r.output_json.title}</span>
              <span className="flex gap-1">
                {r.output_json.stages.map((s, i) => (
                  <StageDot key={i} status={s.status} />
                ))}
              </span>
            </Link>
          ))}
        </section>
      )}
      <PublishQueue />
    </>
  );
}

function NewRun({ pipeline, onClose }: { pipeline: Pipeline; onClose: () => void }) {
  const def = pipeline.steps_json;
  const router = useRouter();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [links, setLinks] = useState("");
  const [idea, setIdea] = useState("");
  const [noCap, setNoCap] = useState<string[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const urls = useMemo(() => links.split(/\s+/).map((l) => l.trim()).filter(Boolean), [links]);
  const preview = urls.map((u) => routeLink(u, noCap.includes(u)));

  return (
    <Card className="mt-4 space-y-3 border-brand/50">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Run · {pipeline.name}</h2>
        <Button tone="ghost" onClick={onClose} aria-label="Close">
          ✕
        </Button>
      </div>
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is this run for?" />
      </Field>
      {def.max_links > 0 ? (
        <Field label={`Links (${def.input})`} hint="One per line.">
          <Textarea rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://" />
        </Field>
      ) : (
        <Field label="Idea (max 5 lines)">
          <Textarea rows={5} value={idea} onChange={(e) => setIdea(e.target.value.split("\n").slice(0, 5).join("\n"))} />
        </Field>
      )}
      {preview.map((s) => (
        <div key={s.url} className={`rounded-xl border p-3 text-sm ${s.status === "blocked" ? "border-dissent/50 bg-dissent/10" : "border-line"}`}>
          <p className="truncate font-mono text-xs">{s.url}</p>
          <p className="mt-1">
            <Badge className="bg-line text-fg">{s.type}</Badge> → <b>{s.provider}</b> ({s.mode})
          </p>
          <p className={`mt-1 text-xs ${s.status === "blocked" ? "text-dissent" : "text-muted"}`}>{s.reason}</p>
          {s.type === "youtube" && (
            <label className="mt-2 flex min-h-tap items-center gap-2 text-xs">
              <input type="checkbox" className="h-5 w-5" checked={noCap.includes(s.url)} onChange={(e) => setNoCap(e.target.checked ? [...noCap, s.url] : noCap.filter((x) => x !== s.url))} />
              This video has no captions
            </label>
          )}
        </div>
      ))}
      <ErrorNote error={err} />
      <Button
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            const run = await api<PipelineRun>("/api/pipelines", { body: { pipeline_id: pipeline.id, title: title.trim() || `${pipeline.name} run`, links: urls, idea, no_captions: noCap } });
            await qc.invalidateQueries({ queryKey: ["pipelines"] });
            router.push(`/pipelines?run=${run.id}`);
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        Start run
      </Button>
    </Card>
  );
}

function CustomBuilder() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [text, setText] = useState("Every time I paste a Reel, make a carousel + LinkedIn post + track affiliate.");
  const [def, setDef] = useState<PipelineDef | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const call = async (approve: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ def: PipelineDef; saved: boolean }>("/api/pipelines/custom", { body: { text, approve } });
      setDef(r.def);
      if (r.saved) {
        toast("Pipeline saved");
        setDef(null);
        await qc.invalidateQueries({ queryKey: ["pipelines"] });
      }
    } catch (e) {
      setErr(e);
      setDef(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-6 space-y-3">
      <h2 className="font-bold">Custom Builder</h2>
      <Field label="Describe the pipeline in plain language">
        <Textarea rows={3} value={text} onChange={(e) => (setText(e.target.value), setDef(null))} />
      </Field>
      <Button tone="ghost" className="w-full" disabled={busy || !text.trim()} onClick={() => call(false)}>
        Generate pipeline JSON
      </Button>
      <ErrorNote error={err} />
      {def && (
        <>
          <pre className="max-h-64 overflow-auto rounded-xl bg-bg p-3 font-mono text-xs">{JSON.stringify({ id: def.id, name: def.name, steps: def.steps.map((s) => s.id), triggers: def.triggers, outputs: def.outputs }, null, 2)}</pre>
          <Button className="w-full" disabled={busy} onClick={() => call(true)}>
            Approve & save
          </Button>
        </>
      )}
    </Card>
  );
}
