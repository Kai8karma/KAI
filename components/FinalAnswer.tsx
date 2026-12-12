"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { buildDissentLog, MIN_MODELS_FOR_VOTE, suggestFinal, toMarkdown } from "@/lib/council";
import { useUi } from "@/lib/store";
import type { FinalAnswer as Final, ImageRequest, SessionDetail } from "@/lib/types";
import { ImageRouterSheet } from "./ImageRouterSheet";
import { Badge, Button, CopyButton, ErrorNote, Field, Input, Textarea } from "./ui";

/** Dissent Log: red-tinted, always visible under the Final Answer. */
export function DissentLog({ detail }: { detail: SessionDetail }) {
  const log = detail.session.status === "open" ? buildDissentLog(detail.cards) : detail.session.dissent_log;
  const n = detail.cards.filter((c) => c.vote === "Dissent").length;
  return (
    <section aria-labelledby="dissent-h" className="rounded-card border border-dissent/40 bg-dissent/10 p-4">
      <h2 id="dissent-h" className="font-bold text-dissent">
        Dissent Log {n > 0 && <span className="text-sm">({n})</span>}
      </h2>
      <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{log}</pre>
    </section>
  );
}

const lines = (t: string) =>
  t
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter((x) => /^https?:\/\//.test(x));

export function FinalEditor({ detail, onDone }: { detail: SessionDetail; onDone: () => void }) {
  const toast = useUi((s) => s.toast);
  const suggestion = suggestFinal(detail.session.question, detail.cards);
  const [f, setF] = useState<Final>(detail.session.draft_final ?? suggestion.final ?? { title: detail.session.question.split("\n")[0]?.slice(0, 120) ?? "", summary: "", risks: "", next_steps: "", sources: [] });
  const [srcText, setSrcText] = useState(f.sources.join("\n"));
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const unvoted = detail.cards.filter((c) => !c.vote).length;
  const enough = detail.cards.length >= MIN_MODELS_FOR_VOTE;
  const blockers = [
    !enough && `Add ${MIN_MODELS_FOR_VOTE - detail.cards.length} more answer${MIN_MODELS_FOR_VOTE - detail.cards.length === 1 ? "" : "s"} (at least ${MIN_MODELS_FOR_VOTE} seats).`,
    unvoted > 0 && `Vote on ${unvoted} card${unvoted === 1 ? "" : "s"} (pasted by mistake? Delete it).`,
    !f.title.trim() && "Write a title.",
    !f.summary.trim() && "Write a summary (or tap Suggest).",
  ].filter((b): b is string => Boolean(b));

  const send = async (outcome: "final" | "no_consensus") => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/council/finalize", {
        body: outcome === "final" ? { outcome, session_id: detail.session.id, final: { ...f, sources: lines(srcText) }, dissent_notes: notes || undefined } : { outcome, session_id: detail.session.id, dissent_notes: notes || undefined },
      });
      toast(outcome === "final" ? "Council Finalized" : "Marked No Consensus");
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-card border border-line bg-card p-4" aria-labelledby="final-h">
      <div className="flex items-center justify-between gap-2">
        <h2 id="final-h" className="font-bold">
          Final Answer
        </h2>
        <Button
          tone="ghost"
          onClick={() => {
            const s = suggestFinal(detail.session.question, detail.cards);
            if (s.final) {
              setF(s.final);
              setSrcText(s.final.sources.join("\n"));
            }
            toast(s.reason, s.final ? "ok" : "err");
          }}
        >
          Suggest
        </Button>
      </div>
      <p className="text-xs text-muted">{suggestion.reason} You approve the final answer — the app never auto-picks a winner.</p>

      <Field label="Title">
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </Field>
      <Field label="Summary">
        <Textarea rows={5} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
      </Field>
      <Field label="Risks">
        <Textarea rows={2} className="min-h-[64px]" value={f.risks} onChange={(e) => setF({ ...f, risks: e.target.value })} />
      </Field>
      <Field label="Next steps">
        <Textarea rows={2} className="min-h-[64px]" value={f.next_steps} onChange={(e) => setF({ ...f, next_steps: e.target.value })} />
      </Field>
      <Field label="Sources" hint="One URL per line">
        <Textarea rows={2} className="min-h-[64px]" value={srcText} onChange={(e) => setSrcText(e.target.value)} />
      </Field>
      <Field label="Extra dissent notes (optional)">
        <Textarea rows={2} className="min-h-[64px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Facts the models disagreed on" />
      </Field>
      <ErrorNote error={err} />
      {blockers.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-line bg-well p-3 text-sm" aria-label="Before you can finalize">
          <li className="font-mono text-[11px] uppercase tracking-wider text-muted">Before you can finalize</li>
          {blockers.map((b) => (
            <li key={b} className="flex gap-2">
              <span aria-hidden="true">○</span> {b}
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button tone="ghost" disabled={busy} onClick={() => send("no_consensus")}>
          No consensus
        </Button>
        <Button disabled={busy || blockers.length > 0} onClick={() => send("final")}>
          Approve & finalize
        </Button>
      </div>
    </section>
  );
}

export function FinalView({ detail }: { detail: SessionDetail }) {
  const toast = useUi((s) => s.toast);
  const [imgOpen, setImgOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const f = detail.session.final_answer;
  const images = useQuery({ queryKey: ["images"], queryFn: () => api<{ images: ImageRequest[] }>("/api/images") });
  if (!f) {
    return (
      <section className="rounded-card border border-line border-l-4 border-l-partial bg-card p-4">
        <h2 className="font-bold">No consensus</h2>
        <p className="text-sm text-muted">Ask a follow-up as a new Council session.</p>
      </section>
    );
  }
  const act = async (action: "save_vault" | "save_brief" | "publish_queue", done: string) => {
    setBusy(true);
    try {
      await api("/api/council/action", { body: { session_id: detail.session.id, action } });
      toast(done);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    } finally {
      setBusy(false);
    }
  };
  const mine = images.data?.images.filter((i) => i.council_session_id === detail.session.id) ?? [];

  return (
    <section className="space-y-3 rounded-card border border-line bg-card p-5" aria-labelledby="final-h">
      <div className="flex items-start justify-between gap-2">
        <h2 id="final-h" className="text-lg font-bold">
          {f.title}
        </h2>
        <Badge className="shrink-0 bg-agree/15 text-agree">approved</Badge>
      </div>
      <p className="whitespace-pre-wrap text-sm">{f.summary}</p>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Risks</p>
        <p className="whitespace-pre-wrap text-sm">{f.risks || "—"}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Next steps</p>
        <p className="whitespace-pre-wrap text-sm">{f.next_steps || "—"}</p>
      </div>
      {f.sources.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {f.sources.map((u) => (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center rounded-full border border-line px-2.5 text-xs text-cyan">
              {new URL(u).hostname}
            </a>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">{detail.session.finalized_at ? `Finalized ${new Date(detail.session.finalized_at).toLocaleString()}` : ""}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={busy} onClick={() => act("save_vault", "Saved to Vault")}>
          Save to Vault
        </Button>
        <Button tone="ghost" disabled={busy} onClick={() => act("save_brief", "Saved as Brief")}>
          Save as Brief
        </Button>
        <Button tone="cyan" disabled={busy} onClick={() => setImgOpen(true)}>
          Generate Images
        </Button>
        <Button tone="ghost" disabled={busy} onClick={() => act("publish_queue", "Added to Publish Queue (Draft)")}>
          Publish to Queue
        </Button>
      </div>
      <CopyButton text={toMarkdown(detail)} label="Copy as Markdown" className="w-full" />
      {mine.length > 0 && (
        <ul className="space-y-1 text-xs text-muted">
          {mine.map((i) => (
            <li key={i.id}>
              Image → <span className="text-cyan">{i.model}</span>
              {i.output_url ? " · has output" : " · awaiting output"}
            </li>
          ))}
        </ul>
      )}
      {imgOpen && <ImageRouterSheet open onClose={() => setImgOpen(false)} initialPrompt={`${f.title}: ${f.summary.slice(0, 300)}`} sessionId={detail.session.id} />}
    </section>
  );
}
