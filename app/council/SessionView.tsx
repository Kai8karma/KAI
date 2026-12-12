"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { buildCouncilPrompt, MODELS } from "@/lib/council";
import { useConfig, useVault } from "@/lib/hooks";
import { describeRedaction, redactForFreeTier } from "@/lib/redact";
import { routeLink } from "@/lib/router";
import { useUi } from "@/lib/store";
import type { SessionDetail, VoteType } from "@/lib/types";
import { CouncilCard } from "@/components/CouncilCard";
import { DissentLog, FinalEditor, FinalView } from "@/components/FinalAnswer";
import { Badge, Button, Card, CopyButton, ErrorNote, Field, Input, Loading, Select, Sheet, Textarea } from "@/components/ui";

export function SessionView({ id }: { id: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const q = useQuery({ queryKey: ["council", id], queryFn: () => api<SessionDetail>(`/api/council/${id}`) });
  const vault = useVault();
  const refresh = () => qc.invalidateQueries({ queryKey: ["council"] });
  const guard = async (p: Promise<unknown>) => {
    try {
      await p;
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    }
  };

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error("Not found")} />;
  const d = q.data;
  const locked = d.session.status !== "open";
  const mc = vault.data?.items.find((i) => i.id === d.session.master_context_id) ?? null;
  const route = d.session.link ? routeLink(d.session.link) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/council" className="inline-flex min-h-tap items-center text-sm text-muted">
          ← History
        </Link>
        <p className="font-mono text-xs text-muted">{d.session.code}</p>
        <h1 className="whitespace-pre-wrap">{d.session.question}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge className="bg-cyan/15 text-cyan">{d.session.status.replace("_", " ")}</Badge>
          <Badge className="bg-line text-muted">Goal: {d.session.goal}</Badge>
          {mc && <Badge className="bg-brand/15 text-brand">Context: {mc.title}</Badge>}
        </div>
        {route && (
          <p className="mt-2 break-all text-xs text-muted">
            {d.session.link} — <span className={route.status === "blocked" ? "text-dissent" : ""}>{route.reason}</span>
          </p>
        )}
      </div>

      {!locked && <FanOut detail={d} masterContext={mc?.content ?? null} onDone={() => void refresh()} />}

      <section aria-label="Council cards">
        <h2 className="mb-2 font-bold">Council Cards ({d.cards.length})</h2>
        {d.cards.length === 0 ? (
          <p className="text-sm text-muted">No answers yet. Copy a prompt above, paste each model’s answer back.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {d.cards.map((c) => (
              <CouncilCard
                key={c.id}
                card={c}
                locked={locked}
                onVote={(vote: VoteType, reason: string) => guard(api("/api/council/vote", { body: { card_id: c.id, vote, dissent_reason: reason } }))}
                onEdit={(patch) => guard(api("/api/council/card", { body: { card_id: c.id, ...patch } }))}
              />
            ))}
          </div>
        )}
      </section>

      {locked ? <FinalView detail={d} /> : <FinalEditor key={d.cards.map((c) => c.vote).join()} detail={d} onDone={() => void refresh()} />}
      <DissentLog detail={d} />
    </div>
  );
}

function FanOut({ detail, masterContext, onDone }: { detail: SessionDetail; masterContext: string | null; onDone: () => void }) {
  const cfg = useConfig();
  const s = detail.session;
  const prompt = useMemo(() => buildCouncilPrompt({ question: s.question, link: s.link, goal: s.goal, masterContext }), [s.question, s.link, s.goal, masterContext]);
  const redacted = useMemo(() => redactForFreeTier(prompt), [prompt]);
  const [paste, setPaste] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Fan out</h2>
        <Badge className="bg-line text-muted">Manual mode</Badge>
      </div>
      <p className="text-sm text-muted">1 tap copies the full prompt. Paste in each app, then paste the answer back.</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {MODELS.map((m) => (
          <CopyButton key={m.id} text={m.freeTier ? redacted.text : prompt} label={m.label} />
        ))}
      </div>
      <p className="rounded-xl border border-partial/40 bg-partial/10 p-2 text-xs">
        Free tiers (DeepSeek, Grok, OpenRouter) may train on prompts → copied redacted: <b>{describeRedaction(redacted)}</b>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setPaste(true)}>Paste answer</Button>
        <Button tone="ghost" disabled={!cfg.data?.fanout_enabled} onClick={() => setApiOpen(true)} title={cfg.data?.fanout_enabled ? "" : "Set OPENROUTER_API_KEY to enable"}>
          API mode{cfg.data?.fanout_enabled ? "" : " (off)"}
        </Button>
      </div>
      {paste && <PasteAnswer onClose={() => setPaste(false)} sessionId={s.id} onDone={onDone} />}
      {apiOpen && <ApiFanout onClose={() => setApiOpen(false)} sessionId={s.id} models={cfg.data?.api_models ?? []} preview={describeRedaction(redacted)} onDone={onDone} />}
    </Card>
  );
}

function PasteAnswer({ onClose, sessionId, onDone }: { onClose: () => void; sessionId: string; onDone: () => void }) {
  const [model, setModel] = useState<string>(MODELS[1].model);
  const [custom, setCustom] = useState("");
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Paste a model answer">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api("/api/council/submit-answer", { body: { session_id: sessionId, model: model === "custom" ? custom.trim() : model, answer } });
            onDone();
            onClose();
          } catch (e2) {
            setErr(e2);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Model">
          <Select value={model} onChange={(e) => setModel(e.target.value)}>
            {MODELS.map((m) => (
              <option key={m.id} value={m.model}>
                {m.label}
              </option>
            ))}
            <option value="custom">Other…</option>
          </Select>
        </Field>
        {model === "custom" && (
          <Field label="Model name">
            <Input required value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. perplexity" />
          </Field>
        )}
        <Field label="Answer" hint="CONFIDENCE and SOURCES are read from the answer if present.">
          <Textarea required rows={7} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </Field>
        <Button
          tone="ghost"
          className="w-full"
          onClick={async () => {
            try {
              setAnswer(await navigator.clipboard.readText());
            } catch {
              setErr(new Error("Clipboard read blocked — long-press the box and Paste."));
            }
          }}
        >
          Paste from clipboard
        </Button>
        <ErrorNote error={err} />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Add Council Card"}
        </Button>
      </form>
    </Sheet>
  );
}

function ApiFanout({ onClose, sessionId, models, preview, onDone }: { onClose: () => void; sessionId: string; models: string[]; preview: string; onDone: () => void }) {
  const [picked, setPicked] = useState<string[]>(models.slice(0, 2));
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Array<{ model: string; ok: boolean; error?: string }>>([]);
  return (
    <Sheet open onClose={onClose} title="API mode — OpenRouter free models">
      <div className="space-y-3">
        <p className="rounded-xl border border-partial/40 bg-partial/10 p-3 text-sm">
          Free models may train on prompts. <b>{preview}</b> before send. The server re-runs redaction and never exposes your key.
        </p>
        {models.map((m) => (
          <label key={m} className="flex min-h-tap items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={picked.includes(m)} onChange={(e) => setPicked(e.target.checked ? [...picked, m] : picked.filter((x) => x !== m))} />
            <span className="break-all font-mono text-xs">{m}</span>
          </label>
        ))}
        {results.map((r) => (
          <p key={r.model} className={`text-sm ${r.ok ? "text-agree" : "text-dissent"}`}>
            {r.ok ? "✓" : "✕"} {r.model} {r.error ? `— ${r.error}` : ""}
          </p>
        ))}
        <ErrorNote error={err} />
        <Button
          className="w-full"
          disabled={busy || picked.length === 0}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await api<{ results: Array<{ model: string; ok: boolean; error?: string }> }>("/api/council/fanout", { body: { session_id: sessionId, models: picked, redaction_previewed: true } });
              setResults(r.results);
              onDone();
            } catch (e) {
              setErr(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Sending (up to 60s)…" : `Send redacted prompt to ${picked.length}`}
        </Button>
      </div>
    </Sheet>
  );
}
