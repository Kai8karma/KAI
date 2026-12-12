"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { useUi } from "@/lib/store";
import type { Pipeline, PipelineRun, RunStage } from "@/lib/types";
import { StageDot } from "@/components/PipelineCard";
import { Badge, Button, Card, ErrorNote, Field, Input, Loading, PageHeader, Select, Textarea } from "@/components/ui";
import { PublishQueue } from "./PublishQueue";

interface RunResponse {
  run: PipelineRun;
  pipeline: Pipeline | null;
}
type Action = Record<string, unknown> & { action: string };

const KINDS = ["carousel", "linkedin_post", "x_thread", "reel_script", "thumbnail", "spec"];

export function RunView({ id }: { id: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const key = ["run", id];
  const q = useQuery({ queryKey: key, queryFn: () => api<RunResponse>(`/api/runs/${id}`) });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const act = async (body: Action, msg?: string) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<RunResponse | { vault_id: string }>(`/api/runs/${id}`, { body });
      if ("run" in r) qc.setQueryData(key, r);
      await qc.invalidateQueries({ queryKey: ["pipelines"] });
      if (body.action === "add_to_queue") await qc.invalidateQueries({ queryKey: ["queue"] });
      if (msg) toast(msg);
      return true;
    } catch (e) {
      setErr(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorNote error={q.error ?? new Error("Run not found")} />;
  const { run, pipeline } = q.data;
  const o = run.output_json;

  return (
    <>
      <Link href="/pipelines" className="mb-2 inline-flex min-h-tap items-center text-sm text-muted">
        ← Pipelines
      </Link>
      <PageHeader title={o.title} sub={`${pipeline?.name ?? "Pipeline"} · ${run.status}`} />
      <ErrorNote error={err} />

      {o.sources.length > 0 && (
        <section className="mb-4 space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Sources</h2>
          {o.sources.map((s, i) => (
            <SourceRow key={`${s.url}-${i}`} s={s} busy={busy} onPaste={(text) => act({ action: "paste_source", index: i, text }, "Source saved")} onNoCap={(value) => act({ action: "set_no_captions", index: i, value })} />
          ))}
        </section>
      )}

      <ol className="space-y-3" aria-label="Stages">
        {o.stages.map((st) => (
          <StageRow key={st.id} st={st} busy={busy} councilId={o.council_session_id} act={act} />
        ))}
      </ol>

      <AddAsset busy={busy} onAdd={(kind, content) => act({ action: "add_to_queue", kind, content }, "Added to queue as Draft")} />

      <Button tone="ghost" className="mt-4 w-full" disabled={busy} onClick={() => act({ action: "save_to_vault" }, "Saved to Vault · Pipelines")}>
        Save run to Vault
      </Button>

      <PublishQueue filter={(i) => i.source_id === run.id} />
    </>
  );
}

function SourceRow({ s, busy, onPaste, onNoCap }: { s: PipelineRun["output_json"]["sources"][number]; busy: boolean; onPaste: (t: string) => Promise<boolean>; onNoCap: (v: boolean) => void }) {
  const [text, setText] = useState(s.pasted);
  return (
    <Card className={s.status === "blocked" ? "border-dissent/50" : ""}>
      <p className="truncate font-mono text-xs">{s.url}</p>
      <p className="mt-1 text-sm">
        <Badge className="bg-line text-fg">{s.type}</Badge> → <b>{s.provider}</b> ({s.mode})
      </p>
      <p className={`mt-1 text-xs ${s.status === "blocked" ? "text-dissent" : "text-muted"}`}>{s.reason}</p>
      {s.type === "youtube" && (
        <label className="mt-2 flex min-h-tap items-center gap-2 text-xs">
          <input type="checkbox" className="h-5 w-5" checked={s.no_captions} disabled={busy} onChange={(e) => onNoCap(e.target.checked)} />
          No captions
        </label>
      )}
      <Field label="Paste transcript / caption / text" hint="We never scrape — you paste what you are allowed to use.">
        <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Button tone="ghost" className="mt-2 w-full" disabled={busy || !text.trim() || text === s.pasted} onClick={() => onPaste(text)}>
        Save pasted text
      </Button>
    </Card>
  );
}

function StageRow({ st, busy, councilId, act }: { st: RunStage; busy: boolean; councilId: string | null; act: (b: Action, m?: string) => Promise<boolean> }) {
  const [notes, setNotes] = useState(st.notes);
  const [reason, setReason] = useState("");
  return (
    <li className="rounded-card border border-line bg-card p-4">
      <div className="flex items-center gap-2">
        <StageDot status={st.status} />
        <p className="flex-1 font-semibold">{st.label}</p>
        <span className="text-xs text-muted">{st.provider}</span>
      </div>
      {st.reason && <p className={`mt-1 text-xs ${st.status === "blocked" ? "text-dissent" : "text-muted"}`}>{st.reason}</p>}

      {st.id === "council" ? (
        <div className="mt-3">
          {councilId ? (
            <Link href={`/council?id=${councilId}`} className="flex min-h-tap items-center justify-center rounded-xl border border-brand/50 text-sm font-semibold text-brand">
              Open Council session →
            </Link>
          ) : (
            <Button className="w-full" disabled={busy} onClick={() => act({ action: "start_council" }, "Council session created")}>
              Start Council
            </Button>
          )}
        </div>
      ) : (
        st.status !== "done" && (
          <div className="mt-3 space-y-2">
            <Textarea rows={2} placeholder="Notes / output for this stage" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Button tone="ghost" disabled={busy || notes === st.notes} onClick={() => act({ action: "stage_notes", stage: st.id, notes })}>
                Save notes
              </Button>
              <Button tone="green" disabled={busy} onClick={() => act({ action: "stage_done", stage: st.id })}>
                Mark done
              </Button>
            </div>
            <div className="flex gap-2">
              <Input placeholder="Blocked because…" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button tone="danger" disabled={busy || !reason.trim()} onClick={() => act({ action: "stage_blocked", stage: st.id, reason }).then((ok) => ok && setReason(""))}>
                Block
              </Button>
            </div>
          </div>
        )
      )}
    </li>
  );
}

function AddAsset({ busy, onAdd }: { busy: boolean; onAdd: (kind: string, content: string) => Promise<boolean> }) {
  const [kind, setKind] = useState(KINDS[0] ?? "carousel");
  const [content, setContent] = useState("");
  return (
    <Card className="mt-4 space-y-2">
      <h2 className="font-bold">Add asset to Publish Queue</h2>
      <p className="text-xs text-muted">Lands as Draft. You approve, schedule and post it yourself.</p>
      <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Asset kind">
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {k.replace(/_/g, " ")}
          </option>
        ))}
      </Select>
      <Textarea rows={4} placeholder="Paste the asset copy" value={content} onChange={(e) => setContent(e.target.value)} />
      <Button className="w-full" disabled={busy || !content.trim()} onClick={() => onAdd(kind, content).then((ok) => ok && setContent(""))}>
        Add as Draft
      </Button>
    </Card>
  );
}
