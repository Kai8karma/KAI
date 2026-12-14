"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, copyText } from "@/lib/client";
import { councilQuestion, TOPICS } from "@/lib/news";
import { useConfig } from "@/lib/hooks";
import { useUi } from "@/lib/store";
import type { NewsItem } from "@/lib/types";
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";

type Feed = { items: NewsItem[]; total: number; last_refreshed: string | null; stale: boolean; sources: Array<{ id: string; label: string }> };
const KINDS = [
  { id: "", label: "All" },
  { id: "news", label: "News" },
  { id: "paper", label: "Papers" },
  { id: "model", label: "Models" },
] as const;
const PROD: Record<string, string> = { ready: "border-agree/50 text-agree", soon: "border-partial/50 text-partial", research: "border-line text-muted" };
const PROD_LABEL: Record<string, string> = { ready: "Production-ready", soon: "Usable soon", research: "Research only" };

function ago(iso: string | null): string {
  if (!iso) return "";
  const h = Math.round((Date.now() - Date.parse(iso)) / 3_600_000);
  return h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export default function NewsPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const cfg = useConfig();
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({ queryKey: ["news", topic, kind], queryFn: () => api<Feed>(`/api/news?topic=${topic}&kind=${kind}`) });
  const autoRefreshed = useRef(false);
  const label = Object.fromEntries((q.data?.sources ?? []).map((s) => [s.id, s.label]));

  const refresh = async () => {
    setBusy("refresh");
    setErr(null);
    try {
      const r = await api<{ added: number; digested: number; sources: Array<{ id: string; ok: boolean }> }>("/api/news/refresh", { body: {} });
      const failed = r.sources.filter((s) => !s.ok).length;
      toast(`${r.added} new · ${r.digested} production takes${failed ? ` · ${failed} source(s) down` : ""}`);
      await qc.invalidateQueries({ queryKey: ["news"] });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };

  // Pull fresh items when the feed is older than 6h (or empty) — no cron needed, $0.
  useEffect(() => {
    if (q.data?.stale && !autoRefreshed.current) {
      autoRefreshed.current = true;
      void refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [q.data?.stale]);

  return (
    <>
      <PageHeader title="News" sub="AI, models & weights, papers, quantum and chips — from free official feeds. Each paper gets an honest “can I ship this?” take." />
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="tnum font-mono text-xs text-muted">
          {q.data ? `${q.data.total} items · updated ${ago(q.data.last_refreshed) || "never"}` : ""}
        </p>
        <Button tone="ghost" disabled={busy !== null} onClick={() => void refresh()}>
          {busy === "refresh" ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl border border-line bg-well p-1" role="tablist" aria-label="Kind">
        {KINDS.map((k) => (
          <button key={k.id} type="button" role="tab" aria-selected={kind === k.id} onClick={() => setKind(k.id)} className={`min-h-[40px] rounded-lg text-xs font-semibold ${kind === k.id ? "bg-card text-fg shadow-sm" : "text-muted"}`}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="Topics">
        {[{ id: "", label: "Top" }, ...TOPICS].map((t) => (
          <button key={t.id} type="button" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)} className={`min-h-tap shrink-0 rounded-full border px-3 text-xs font-semibold ${topic === t.id ? "border-fg text-fg" : "border-line text-muted"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <ErrorNote error={err ?? q.error} />
      {q.isLoading && <Loading />}
      {q.data && !q.data.items.length && <Empty title={busy ? "Pulling the latest…" : "Nothing here yet"}>{busy ? "Reading 11 free sources." : "Tap Refresh."}</Empty>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {q.data?.items.map((i) => (
          <NewsCard key={i.id} item={i} source={label[i.source] ?? i.source} canDigest={Boolean(cfg.data?.fanout_enabled)} />
        ))}
      </div>
    </>
  );
}

function NewsCard({ item: i, source, canDigest }: { item: NewsItem; source: string; canDigest: boolean }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState<"digest" | "council" | null>(null);
  const [open, setOpen] = useState(false);
  const d = i.digest;

  const digest = async () => {
    setBusy("digest");
    try {
      await api("/api/news/digest", { body: { id: i.id } });
      setOpen(true);
      await qc.invalidateQueries({ queryKey: ["news"] });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    } finally {
      setBusy(null);
    }
  };
  const council = async () => {
    setBusy("council");
    try {
      const r = await api<{ session_id: string }>("/api/council/create", { body: { question: councilQuestion(i), goal: "Research" } });
      router.push(`/council?id=${r.session_id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
      setBusy(null);
    }
  };

  return (
    <Card className="kai-rise flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate font-mono uppercase tracking-wider">{source}</span>
        <span className="shrink-0">{ago(i.published_at)}</span>
      </div>
      <a href={i.url} target="_blank" rel="noreferrer" className="font-semibold leading-snug hover:underline">
        {i.title}
      </a>
      {i.summary && <p className="line-clamp-3 text-xs text-muted">{i.summary}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {i.topics.map((t) => (
          <Badge key={t} className="border border-line text-muted">
            {TOPICS.find((x) => x.id === t)?.label ?? t}
          </Badge>
        ))}
        {i.code_url && (
          <a href={i.code_url} target="_blank" rel="noreferrer" className="text-xs underline">
            {i.kind === "model" ? "weights" : "code"}
          </a>
        )}
        {d && <Badge className={`border ${PROD[d.production]}`}>{PROD_LABEL[d.production]}</Badge>}
      </div>
      {d && (
        <div className="space-y-2">
          <button type="button" className="min-h-tap text-left text-xs underline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Hide production take" : "Production take"}
          </button>
          {open && (
            <div className="space-y-2 rounded-xl border border-line bg-well p-3 text-sm">
              <p>{d.what}</p>
              {d.why && <p className="text-xs text-muted">{d.why}</p>}
              {d.how_to_use && (
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted">How to use it</p>
                  <p className="whitespace-pre-wrap text-xs">{d.how_to_use}</p>
                </div>
              )}
              {d.try_it && (
                <div className="relative">
                  <pre className="max-h-56 overflow-auto rounded-lg border border-line bg-bg p-2 font-mono text-[11px] leading-relaxed">{d.try_it}</pre>
                  <button type="button" className="absolute right-1.5 top-1.5 rounded border border-line bg-card px-2 py-0.5 text-[10px]" onClick={() => void copyText(d.try_it).then(() => toast("Copied"))}>
                    Copy
                  </button>
                </div>
              )}
              <p className="font-mono text-[10px] text-muted">by {d.model} · check before you ship</p>
            </div>
          )}
        </div>
      )}
      <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
        <Button tone="ghost" disabled={busy !== null || !canDigest || Boolean(d)} onClick={() => void digest()} title={canDigest ? "" : "Needs a model: OPENROUTER_API_KEY, a free provider key, or Workers AI"}>
          {busy === "digest" ? "Reading…" : d ? "Take ready" : "Can I ship it?"}
        </Button>
        <Button tone="ghost" disabled={busy !== null} onClick={() => void council()}>
          {busy === "council" ? "Opening…" : "Ask Council"}
        </Button>
      </div>
    </Card>
  );
}
