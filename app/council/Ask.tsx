"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { routeAsk } from "@/lib/askRouter";
import { GOALS, MODELS } from "@/lib/council";
import { useConfig, useMesh, useSeatScores } from "@/lib/hooks";
import { parseRepo } from "@/lib/repo";
import { drafts, queue } from "@/lib/offline";
import { routeLink } from "@/lib/router";
import { useUi } from "@/lib/store";
import type { CouncilSession, Goal } from "@/lib/types";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Loading, Textarea } from "@/components/ui";

const DRAFT = "council-new";
const EXAMPLES = ["Which of my subscriptions actually shipped something this month?", "Rewrite my cold email opener three ways and pick the strongest.", "Is the main claim in this video supported?"];

export function AskForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [question, setQuestion] = useState("");
  const [link, setLink] = useState("");
  const [goal, setGoal] = useState<Goal>("Research");
  const [repo, setRepo] = useState("");
  const [tier, setTier] = useState<"standard" | "max">("standard");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    drafts
      .get(DRAFT)
      .then((d) => {
        if (d) {
          setQuestion(d.question);
          setLink(d.link);
          setGoal(d.goal as Goal);
          setSavedAt(d.saved_at);
        }
      })
      .catch(() => undefined)
      .finally(() => (loaded.current = true));
  }, []);

  useEffect(() => {
    if (!loaded.current || (!question && !link)) return;
    const t = setTimeout(() => {
      const saved_at = new Date().toISOString();
      void drafts.set(DRAFT, { question, link, goal, saved_at }).then(() => setSavedAt(saved_at));
    }, 400);
    return () => clearTimeout(t);
  }, [question, link, goal]);

  const validLink = /^https?:\/\/\S+$/.test(link.trim());
  const route = validLink ? routeLink(link.trim()) : null;
  const subs = useMesh().data?.subscriptions ?? null;
  const cfg = useConfig();
  const scores = useSeatScores();
  const auto = Boolean(cfg.data?.fanout_enabled);
  const ask = question.trim().length > 8 ? routeAsk({ question, link: validLink ? link.trim() : null, goal, subs: auto ? null : subs, scores }) : null;
  const repoParsed = parseRepo(repo);

  const submit = async () => {
    setErr(null);
    const body = { question: question.trim(), link: validLink ? link.trim() : null, goal, repo: repoParsed, tier };
    if (!body.question) return setErr(new Error("Ask a question first."));
    if (repo.trim() && !repoParsed) return setErr(new Error("Repo must be owner/name or a github.com link."));
    if (link.trim() && !validLink) return setErr(new Error("Link must start with https://"));
    setBusy(true);
    try {
      if (!navigator.onLine) {
        await queue.add({ path: "/api/council/create", body, queued_at: new Date().toISOString() });
        toast("Offline — saved locally, will sync when back online");
      } else {
        const r = await api<{ session_id: string }>("/api/council/create", { body });
        await qc.invalidateQueries({ queryKey: ["council"] });
        router.push(`/council?id=${r.session_id}`);
      }
      await drafts.clear(DRAFT);
      setQuestion("");
      setLink("");
      setRepo("");
      setSavedAt(null);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Ask the Council</h2>
        {savedAt && <Badge className="bg-received/15 text-received">Saved locally</Badge>}
      </div>
      <Field label="Question">
        <Textarea rows={4} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What should the Council decide?" />
      </Field>
      <div className="flex flex-wrap gap-2" aria-label="Example questions">
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" className="min-h-tap rounded-full border border-line px-3 text-left text-xs text-muted" onClick={() => setQuestion(ex)}>
            {ex}
          </button>
        ))}
      </div>
      <Field label="Link (optional)" hint="YouTube, Reel, LinkedIn, article or PDF">
        <Input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
      </Field>
      {route && (
        <p className={`rounded-xl border p-3 text-xs ${route.status === "blocked" ? "border-dissent/50 text-dissent" : "border-line text-muted"}`}>
          <Badge className="bg-line text-fg">{route.type}</Badge> → <b className="text-fg">{route.provider}</b>: {route.reason}
        </p>
      )}
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Goal</legend>
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-well p-1">
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={goal === g}
              onClick={() => setGoal(g)}
              className={`min-h-[40px] rounded-lg text-xs font-semibold ${goal === g ? "bg-card text-fg shadow-sm" : "text-muted"}`}
            >
              {g}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="GitHub repo (optional)" hint="owner/name or link. Seats read its README, files, issues and commits; a finalized plan can go to the agent as a draft PR.">
        <Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="Kai8karma/KAI" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Models</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-well p-1">
          {(["standard", "max"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tier === t} onClick={() => setTier(t)} className={`min-h-[40px] rounded-lg text-xs font-semibold ${tier === t ? "bg-card text-fg shadow-sm" : "text-muted"}`}>
              {t === "standard" ? "Standard · ~$0.04" : "Max · flagship ~$0.40"}
            </button>
          ))}
        </div>
      </fieldset>
      {ask && (
        <div className="rounded-xl border border-line bg-well p-3" aria-live="polite">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted">Suggested seats</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ask.seats.map((s, i) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-semibold">
                <span className="font-mono text-muted">{i + 1}</span> {MODELS.find((m) => m.id === s)?.label}
              </span>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">{ask.reason} You can still use any seat.</p>
        </div>
      )}
      <ErrorNote error={err} />
      <Button className="w-full" onClick={submit} disabled={busy}>
        {busy ? "Creating…" : "Ask the Council"}
      </Button>
    </Card>
  );
}

const STATUS: Record<string, string> = {
  open: "bg-cyan/15 text-cyan",
  finalized: "bg-agree/15 text-agree",
  no_consensus: "bg-dissent/15 text-dissent",
};

export function SessionList() {
  const q = useQuery({ queryKey: ["council"], queryFn: () => api<{ sessions: Array<CouncilSession & { card_count: number }> }>("/api/council") });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorNote error={q.error} />;
  const sessions = q.data?.sessions ?? [];
  if (!sessions.length) return <Empty title="No Council yet — Ask your first question">Pick an example above to start.</Empty>;
  return (
    <section aria-label="Council history" className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">History</h2>
      {sessions.map((s) => (
        <Link key={s.id} href={`/council?id=${s.id}`} className="block rounded-card border border-line bg-card p-4 hover:border-brand/60">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted">{s.code}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[s.status] ?? ""}`}>{s.status.replace("_", " ")}</span>
          </div>
          <p className="mt-1 line-clamp-2 font-semibold">{s.final_answer?.title ?? s.question}</p>
          <p className="mt-1 text-xs text-muted">
            {s.goal} · {s.card_count} card{s.card_count === 1 ? "" : "s"}
          </p>
        </Link>
      ))}
    </section>
  );
}
