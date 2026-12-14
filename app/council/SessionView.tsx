"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiStream } from "@/lib/client";
import { buildCouncilPrompt, MODELS, seatModel } from "@/lib/council";
import { useConfig, useMesh, useSeatScores, useVault } from "@/lib/hooks";
import { orderSeats, routeAsk, type SeatId } from "@/lib/askRouter";
import { describeRedaction, redactForFreeTier } from "@/lib/redact";
import { routeLink } from "@/lib/router";
import { useUi } from "@/lib/store";
import type { SessionDetail, VoteType } from "@/lib/types";
import { CouncilCard } from "@/components/CouncilCard";
import { DissentLog, FinalEditor, FinalView } from "@/components/FinalAnswer";
import { AfterDecision } from "@/components/Superagent";
import { Badge, Button, Card, CopyButton, ErrorNote, Field, Input, Loading, Select, Sheet, Textarea } from "@/components/ui";
import type React from "react";

const MIN_CARDS = 2;

export function SessionView({ id }: { id: string }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const q = useQuery({ queryKey: ["council", id], queryFn: () => api<SessionDetail>(`/api/council/${id}`) });
  const vault = useVault();
  const subs = useMesh().data?.subscriptions ?? null;
  const cfg = useConfig();
  const auto = Boolean(cfg.data?.fanout_enabled);
  const scores = useSeatScores();
  const [seat, setSeat] = useState<SeatId | null>(null);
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
  // Auto mode reaches every seat through OpenRouter, so no subscription is needed for a seat.
  const ask = routeAsk({ question: d.session.question, link: d.session.link, goal: d.session.goal, subs: auto ? null : subs, scores });
  const order = orderSeats(ask.seats);
  const active: SeatId = seat ?? order.find((s) => !d.cards.some((c) => c.model === modelOf(s))) ?? order[0] ?? "claude";
  const known = new Set<string>(MODELS.map((m) => m.model));
  const others = d.cards.filter((c) => !known.has(c.model));
  const cardsFor = (s: SeatId) => d.cards.filter((c) => c.model === modelOf(s));
  const cardProps = (c: CouncilCardRow) => ({
    card: c,
    locked,
    onVote: (vote: VoteType, reason: string) => guard(api("/api/council/vote", { body: { card_id: c.id, vote, dissent_reason: reason } })),
    onEdit: (patch: { answer?: string; confidence?: number; sources?: string[] }) => guard(api("/api/council/card", { body: { card_id: c.id, ...patch } })),
    onDelete: locked ? undefined : () => guard(api("/api/council/card", { method: "DELETE", body: { card_id: c.id } })),
  });

  return (
    <div className="space-y-5">
      <div>
        <Link href="/council" className="inline-flex min-h-tap items-center text-sm text-muted">
          ← History
        </Link>
        <p className="font-mono text-xs text-muted">{d.session.code}</p>
        <h1 className="whitespace-pre-wrap text-[22px] font-bold leading-snug">{d.session.question}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge className="border border-line text-fg">{d.session.status.replace("_", " ")}</Badge>
          <Badge className="border border-line text-muted">Goal: {d.session.goal}</Badge>
          {mc && <Badge className="border border-line text-muted">Context: {mc.title}</Badge>}
          {d.session.repo && (
            <a href={`https://github.com/${d.session.repo}`} target="_blank" rel="noreferrer" className="inline-flex">
              <Badge className="border border-line font-mono text-muted">{d.session.repo}</Badge>
            </a>
          )}
          {d.session.tier === "max" && <Badge className="border border-fg text-fg">Max</Badge>}
        </div>
        {route && (
          <p className="mt-2 break-all text-xs text-muted">
            {d.session.link} — <span className={route.status === "blocked" ? "text-dissent" : ""}>{route.reason}</span>
          </p>
        )}
      </div>

      <Steps detail={d} />

      {!locked && cfg.data && <AutoPanel sessionId={d.session.id} tier={d.session.tier ?? "standard"} enabled={auto} suggested={ask.seats} cards={d.cards} onDone={() => void refresh()} />}

      {!locked && (
        <section aria-label="Council seats" className="space-y-2">
          <p className="text-xs text-muted">
            <span className="font-mono uppercase tracking-wider">Suggested:</span> {ask.seats.map((s) => labelOf(s)).join(", ")} · {ask.reason}
          </p>
          <SeatKeypad order={order} suggested={ask.seats} active={active} cards={d.cards} onPick={setSeat} />
        </section>
      )}

      {!locked ? (
        <SeatWorkspace
          key={active}
          seat={active}
          detail={d}
          masterContext={mc?.content ?? null}
          cards={cardsFor(active)}
          cardProps={cardProps}
          auto={auto}
          onDone={() => void refresh()}
        />
      ) : (
        <section aria-label="Council cards" className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {d.cards.map((c) => (
            <CouncilCard key={c.id} {...cardProps(c)} />
          ))}
        </section>
      )}

      {!locked && others.length > 0 && (
        <section aria-label="Other seats" className="space-y-3">
          <h2 className="text-sm font-semibold text-muted">Other seats</h2>
          {others.map((c) => (
            <CouncilCard key={c.id} {...cardProps(c)} />
          ))}
        </section>
      )}

      {locked ? <FinalView detail={d} /> : <FinalEditor key={`${d.cards.map((c) => c.vote).join()}|${d.session.draft_final ? "draft" : ""}`} detail={d} onDone={() => void refresh()} />}
      {locked && <AfterDecision detail={d} />}
      <DissentLog detail={d} />
    </div>
  );
}

type CouncilCardRow = SessionDetail["cards"][number];
const modelOf = (s: SeatId) => MODELS.find((m) => m.id === s)?.model ?? s;
const labelOf = (s: SeatId) => MODELS.find((m) => m.id === s)?.label ?? s;

/** Where am I? 1 Ask → 2 Get answers → 3 Vote → 4 Finalize. */
function Steps({ detail }: { detail: SessionDetail }) {
  const cards = detail.cards.length;
  const unvoted = detail.cards.filter((c) => !c.vote).length;
  const locked = detail.session.status !== "open";
  const current = locked ? 5 : cards < MIN_CARDS ? 2 : unvoted > 0 ? 3 : 4;
  const steps = [
    { n: 1, label: "Ask", hint: "Done" },
    { n: 2, label: "Get answers", hint: cards < MIN_CARDS ? `${cards}/${MIN_CARDS} seats answered` : `${cards} answers` },
    { n: 3, label: "Vote", hint: unvoted ? `${unvoted} card${unvoted === 1 ? "" : "s"} to vote` : "All voted" },
    { n: 4, label: "Finalize", hint: locked ? "Done" : "Write the final answer" },
  ];
  return (
    <ol className="grid grid-cols-4 overflow-hidden rounded-xl border border-line bg-card text-center" aria-label="Session steps">
      {steps.map((s) => {
        const done = s.n < current;
        const now = s.n === current;
        return (
          <li key={s.n} aria-current={now ? "step" : undefined} className={`border-line px-1 py-2 [&:not(:first-child)]:border-l ${now ? "bg-well" : ""}`}>
            <p className={`font-mono text-[11px] ${now ? "text-fg" : "text-muted"}`}>{done ? "✓" : s.n}</p>
            <p className={`text-xs font-semibold ${now ? "text-fg" : done ? "text-muted" : "text-muted/70"}`}>{s.label}</p>
            <p className="truncate text-[10px] text-muted">{now || done ? s.hint : ""}</p>
          </li>
        );
      })}
    </ol>
  );
}

const DOT: Record<string, string> = { none: "bg-line", answered: "bg-fg", Agree: "bg-agree", Partial: "bg-partial", Dissent: "bg-dissent" };
const STATE_LABEL: Record<string, string> = { none: "no answer", answered: "needs vote", Agree: "agree", Partial: "partial", Dissent: "dissent" };

/** 3×2 thumb keypad: one key per seat, status dot + word, suggested seats first. */
function SeatKeypad({ order, suggested, active, cards, onPick }: { order: SeatId[]; suggested: SeatId[]; active: SeatId; cards: CouncilCardRow[]; onPick: (s: SeatId) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Seats">
      {order.map((s) => {
        const mine = cards.filter((c) => c.model === modelOf(s));
        const last = mine[mine.length - 1];
        const state = !last ? "none" : last.vote ?? "answered";
        const rank = suggested.indexOf(s);
        const on = s === active;
        return (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${labelOf(s)}: ${STATE_LABEL[state]}${rank >= 0 ? `, suggested ${rank + 1}` : ""}`}
            onClick={() => onPick(s)}
            className={`min-h-[52px] min-w-0 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${on ? "border-fg bg-card text-fg" : "border-line bg-well text-muted"}`}
          >
            <span className="flex items-center justify-between gap-1">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[state]}`} aria-hidden="true" />
              <span className="font-mono text-[10px]">{rank >= 0 ? `#${rank + 1}` : ""}</span>
            </span>
            <span className="block truncate text-[13px] font-semibold">{labelOf(s)}</span>
            <span className="block truncate text-[10px]">{STATE_LABEL[state]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The one focused seat: copy its prompt, paste its answer, vote — without leaving the screen. */
function SeatWorkspace({
  seat,
  detail,
  masterContext,
  cards,
  cardProps,
  auto,
  onDone,
}: {
  seat: SeatId;
  detail: SessionDetail;
  masterContext: string | null;
  cards: CouncilCardRow[];
  cardProps: (c: CouncilCardRow) => React.ComponentProps<typeof CouncilCard>;
  auto: boolean;
  onDone: () => void;
}) {
  const s = detail.session;
  const m = MODELS.find((x) => x.id === seat) ?? MODELS[0];
  const prompt = useMemo(() => buildCouncilPrompt({ question: s.question, link: s.link, goal: s.goal, masterContext }), [s.question, s.link, s.goal, masterContext]);
  const redacted = useMemo(() => redactForFreeTier(prompt), [prompt]);
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false);

  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/council/submit-answer", { body: { session_id: s.id, model: m.model, answer } });
      setAnswer("");
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3" aria-label={`${m.label} seat`}>
      {cards.map((c) => (
        <CouncilCard key={c.id} {...cardProps(c)} />
      ))}
      {auto && <p className="text-xs text-muted">{cards.length ? "" : `No ${m.label} answer yet. Use “Ask more seats” above, or paste one manually.`}</p>}
      <ManualWrap auto={auto} label={m.label}>
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold">{cards.length ? `Add another ${m.label} answer` : `${m.label}`}</h2>
          {m.freeTier && <Badge className="border border-partial/50 text-partial">free tier · redacted</Badge>}
        </div>
        <ol className="space-y-1 text-sm text-muted">
          <li>
            <span className="font-mono text-fg">1</span> Copy the prompt and paste it into {m.label}.
          </li>
          <li>
            <span className="font-mono text-fg">2</span> Copy {m.label}’s reply and paste it below.
          </li>
        </ol>
        <CopyButton className="w-full" text={m.freeTier ? redacted.text : prompt} label={`Copy prompt for ${m.label}`} />
        {m.freeTier && (
          <p className="font-mono text-[11px] text-muted">
            {describeRedaction(redacted)} · free models may train on prompts
          </p>
        )}
        <Textarea rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={`Paste ${m.label}’s answer`} aria-label={`${m.label} answer`} />
        <div className="grid grid-cols-2 gap-2">
          <Button
            tone="ghost"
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
          <Button disabled={busy || !answer.trim()} onClick={add}>
            {busy ? "Saving…" : "Add answer"}
          </Button>
        </div>
        <ErrorNote error={err} />
        <div className="border-t border-line pt-3">
          <Button tone="ghost" className="w-full" onClick={() => setOther(true)}>
            Other model…
          </Button>
        </div>
      </Card>
      </ManualWrap>
      {other && <PasteAnswer onClose={() => setOther(false)} sessionId={s.id} onDone={onDone} />}
    </section>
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

/** Auto mode keeps manual paste one tap away; without a key it is the main path. */
function ManualWrap({ auto, label, children }: { auto: boolean; label: string; children: React.ReactNode }) {
  if (!auto) return <>{children}</>;
  return (
    <details className="group">
      <summary className="flex min-h-tap cursor-pointer list-none items-center text-sm text-muted underline">Paste a {label} answer manually instead</summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}

type AutoResult = {
  results: Array<{ seat: string; ok: boolean; error?: string; served_by?: string; fallback?: boolean }>;
  synth: { ok: boolean; error?: string; votes?: number; served_by?: string };
  cost_usd: number;
  memory: boolean;
  semantic: boolean;
  tools: Array<{ tool: string; ok: boolean; n: number; error?: string }>;
  repo: { ok: boolean; error?: string } | null;
  redaction: { count: number };
};
type AutoEvent =
  | { type: "context"; tools: AutoResult["tools"]; memory: boolean; semantic: boolean; repo: AutoResult["repo"]; redacted: number }
  | { type: "seat_start"; seat: SeatId; model: string }
  | { type: "seat_attempt"; seat: SeatId; label: string }
  | { type: "delta"; seat: SeatId; text: string }
  | { type: "seat_done"; seat: SeatId; ok: boolean; error?: string; served_by?: string; fallback?: boolean }
  | { type: "synth_start"; model: string }
  | ({ type: "done" } & AutoResult)
  | { type: "error"; error: string };
type Live = { model: string; text: string; status: "streaming" | "done" | "error"; error?: string };

/** One seat answering live: text appears as the model writes it. */
function LivePane({ seat, live }: { seat: SeatId; live: Live }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [live.text]);
  const dot = live.status === "streaming" ? "bg-cyan animate-pulse motion-reduce:animate-none" : live.status === "done" ? "bg-agree" : "bg-dissent";
  return (
    <div className="kai-rise rounded-xl border border-line bg-well p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
          {labelOf(seat)}
        </span>
        <span className="truncate font-mono text-[10px] text-muted">{live.model}</span>
      </div>
      <div ref={ref} className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed text-fg/90">
        {live.status === "error" ? <span className="text-dissent">{live.error}</span> : live.text || <span className="text-muted">Thinking…</span>}
        {live.status === "streaming" && live.text && <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse bg-fg/60 motion-reduce:animate-none" aria-hidden="true" />}
      </div>
    </div>
  );
}

/**
 * Auto mode: ask once → every suggested seat answers server-side, streamed live → synthesizer drafts the final
 * answer and votes. Runs by itself the first time an empty session opens. You review, change any vote, and finalize.
 */
function AutoPanel({ sessionId, tier, enabled, suggested, cards, onDone }: { sessionId: string; tier: "standard" | "max"; enabled: boolean; suggested: SeatId[]; cards: CouncilCardRow[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"research" | "seats" | "synth" | null>(null);
  const [live, setLive] = useState<Partial<Record<SeatId, Live>>>({});
  const [ctx, setCtx] = useState<Extract<AutoEvent, { type: "context" }> | null>(null);
  const [res, setRes] = useState<AutoResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const started = useRef(false);
  const answered = new Set(cards.map((c) => c.model));
  const missing = MODELS.filter((m) => !answered.has(m.model)).map((m) => m.id);

  const run = async (seats: SeatId[]) => {
    if (!seats.length) return;
    setBusy(true);
    setErr(null);
    setRes(null);
    setLive({});
    setPhase("research");
    try {
      await apiStream<AutoEvent>("/api/council/auto/stream", { session_id: sessionId, seats }, (e) => {
        if (e.type === "context") {
          setCtx(e);
          setPhase("seats");
        } else if (e.type === "seat_start") setLive((l) => ({ ...l, [e.seat]: { model: e.model, text: "", status: "streaming" } }));
        else if (e.type === "seat_attempt") // a new provider is trying: clear text from the one that failed
          setLive((l) => ({ ...l, [e.seat]: { ...(l[e.seat] as Live), text: "", model: e.label.startsWith("OpenRouter") ? (l[e.seat]?.model ?? e.label) : `via ${e.label}` } }));
        else if (e.type === "delta") setLive((l) => ({ ...l, [e.seat]: { ...(l[e.seat] as Live), text: (l[e.seat]?.text ?? "") + e.text } }));
        else if (e.type === "seat_done") {
          setLive((l) => ({ ...l, [e.seat]: { ...(l[e.seat] as Live), status: e.ok ? "done" : "error", error: e.error } }));
          if (e.ok) onDone(); // card is saved: show it under its seat right away
        } else if (e.type === "synth_start") setPhase("synth");
        else if (e.type === "done") setRes(e);
        else if (e.type === "error") setErr(new Error(e.error));
      });
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
      setPhase(null);
    }
  };

  useEffect(() => {
    const flag = `kai:auto:${sessionId}`;
    if (!enabled || started.current || cards.length > 0 || sessionStorage.getItem(flag)) return;
    started.current = true;
    sessionStorage.setItem(flag, "1");
    void run(suggested);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per session on first open
  }, [enabled, sessionId]);

  if (!enabled) {
    return (
      <Card className="space-y-1 border-partial/40">
        <p className="text-sm font-semibold">Auto mode is off</p>
        <p className="text-xs text-muted">
          With an OpenRouter key, a free provider key (Groq, Cerebras, Gemini, …) or Workers AI on Cloudflare, every seat answers by itself and a draft final answer is written for you. Until then, paste answers manually below.
        </p>
      </Card>
    );
  }

  const seatsLive = Object.entries(live) as Array<[SeatId, Live]>;
  const info = res ?? (ctx ? { tools: ctx.tools, memory: ctx.memory, semantic: ctx.semantic, repo: ctx.repo, redaction: { count: ctx.redacted } } : null);
  const PHASE = { research: "Gathering evidence, repo and memory…", seats: `Seats answering live · ${seatsLive.filter(([, l]) => l.status !== "streaming").length}/${seatsLive.length} done`, synth: "Drafting the final answer and suggesting votes…" };

  return (
    <Card className="space-y-3" aria-live="polite" aria-busy={busy}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Auto council</p>
        {res ? <span className="tnum font-mono text-xs text-muted">${res.cost_usd.toFixed(4)}</span> : phase && <span className="text-xs text-muted">{PHASE[phase]}</span>}
      </div>
      {busy && phase === "research" && (
        <div className="h-1 overflow-hidden rounded-full bg-well" aria-hidden="true">
          <div className="kai-indeterminate h-full w-1/3 rounded-full bg-fg/60" />
        </div>
      )}
      {seatsLive.length > 0 && (busy || !res) && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {seatsLive.map(([seat, l]) => (
            <LivePane key={seat} seat={seat} live={l} />
          ))}
        </div>
      )}
      {res && (
        <ul className="space-y-0.5 text-xs">
          {res.results.map((r) => (
            <li key={r.seat} className={r.ok ? "text-fg" : "text-dissent"}>
              {r.ok ? "✓" : "✕"} {labelOf(r.seat as SeatId)} <span className="font-mono text-muted">{r.fallback ? `via ${r.served_by} (free fallback)` : seatModel(r.seat as SeatId, tier)}</span>
              {r.error ? ` — ${r.error}` : ""}
            </li>
          ))}
          <li className={res.synth.ok ? "text-fg" : "text-dissent"}>
            {res.synth.ok ? `✓ Draft written, ${res.synth.votes ?? 0} votes suggested. Review below, change any vote, then Finalize.` : `✕ Draft: ${res.synth.error}`}
          </li>
        </ul>
      )}
      {info && (
        <ul className="space-y-0.5 text-xs text-muted">
          {info.repo && <li className={info.repo.ok ? "" : "text-dissent"}>{info.repo.ok ? "Repo context included." : `Repo context skipped: ${info.repo.error}`}</li>}
          {info.memory && <li>Related past decisions included from memory{info.semantic ? " (matched by meaning)" : ""}.</li>}
          {info.tools.length > 0 && <li>Research: {info.tools.map((t) => (t.ok ? `${t.tool} ${t.n}` : `${t.tool} ✕ ${t.error}`)).join(" · ")}</li>}
          {info.redaction.count > 0 && <li>{info.redaction.count} private item(s) redacted before sending.</li>}
        </ul>
      )}
      {!busy && !res && !seatsLive.length && <p className="text-xs text-muted">{cards.length ? `${cards.length} answer${cards.length === 1 ? "" : "s"} in.` : "Ready."} Each seat runs on its API model through OpenRouter, so no copy-paste.</p>}
      <ErrorNote error={err} />
      {!busy && missing.length > 0 && (
        <Button tone="ghost" className="w-full" onClick={() => void run(cards.length ? missing.filter((m) => suggested.includes(m)).concat(missing.filter((m) => !suggested.includes(m))).slice(0, 2) : suggested)}>
          {cards.length ? "Ask 2 more seats" : `Ask ${suggested.map(labelOf).join(", ")}`}
        </Button>
      )}
    </Card>
  );
}
