"use client";
import Link from "next/link";
import type { Pipeline, PipelineRun, StageStatus } from "@/lib/types";
import { Badge, Button } from "./ui";

export function StageDot({ status }: { status: StageStatus }) {
  const cls = status === "done" ? "bg-agree" : status === "blocked" ? "bg-dissent" : "bg-partial";
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${cls}`} aria-label={status} />;
}

export function PipelineCard({ p, runs, onRun }: { p: Pipeline; runs: PipelineRun[]; onRun: () => void }) {
  const last = runs[0];
  const def = p.steps_json;
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="font-bold">{p.name}</p>
        <Badge className={p.type === "custom" ? "bg-cyan/15 text-cyan" : "bg-brand/15 text-brand"}>{p.type}</Badge>
      </div>
      <p className="text-xs text-muted">In: {def.input}</p>
      <ol className="flex flex-wrap items-center gap-1 text-[11px]" aria-label="Steps">
        {def.steps.map((s, i) => (
          <li key={`${s.id}-${i}`} className="flex items-center gap-1">
            <span className="rounded-md bg-line px-1.5 py-0.5">{s.label}</span>
            {i < def.steps.length - 1 && <span className="text-muted">→</span>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">Out: {def.outputs.join(", ").replace(/_/g, " ")}</p>
      <p className="text-xs text-muted">
        {runs.length} run{runs.length === 1 ? "" : "s"} · last {p.last_run ? new Date(p.last_run).toLocaleDateString() : "never"}
      </p>
      {last && (
        <Link href={`/pipelines?run=${last.id}`} className="flex min-h-tap items-center gap-2 text-sm">
          <span className="flex gap-1">
            {last.output_json.stages.map((s, i) => (
              <StageDot key={i} status={s.status} />
            ))}
          </span>
          <span className="truncate text-muted">{last.output_json.title}</span>
        </Link>
      )}
      <Button className="mt-auto" onClick={onRun}>
        Run
      </Button>
    </article>
  );
}
