"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { useConfig } from "@/lib/hooks";
import { parseRepo } from "@/lib/repo";
import { ROADMAP_STATUSES } from "@/lib/roadmap";
import { useUi } from "@/lib/store";
import type { RoadmapItem } from "@/lib/types";
import { Badge, Button, Card, ErrorNote, Field, Input } from "./ui";

type Row = RoadmapItem & { code: string | null; cost_usd: number };
const DEFAULT_REPO = "Kai8karma/sanatan-science-revival";
const LABEL: Record<RoadmapItem["status"], string> = { todo: "To do", council: "Council", building: "Agent building", review: "In review", done: "Done" };
const DOT: Record<RoadmapItem["status"], string> = { todo: "bg-line", council: "bg-cyan", building: "bg-partial", review: "bg-fg", done: "bg-agree" };

/** D · Roadmap: ROADMAP.md → a Council per item → draft PR (code) or plan (human) → merged → next item. */
export function RoadmapBoard() {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useUi((s) => s.toast);
  const cfg = useConfig();
  const [repoText, setRepoText] = useState(DEFAULT_REPO);
  const repo = parseRepo(repoText);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({ queryKey: ["roadmap", repo], queryFn: () => api<{ repos: string[]; items: Row[] }>(`/api/roadmap?repo=${encodeURIComponent(repo ?? "")}`), enabled: Boolean(repo) });
  const items = q.data?.items ?? [];
  const synced = useRef<string | null>(null);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setErr(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["roadmap"] });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };
  const sync = () =>
    act("sync", async () => {
      const r = await api<{ changed: Array<{ title: string; to: string }>; started: { title: string } | null; pr_error?: string }>("/api/roadmap/sync", { body: { repo } });
      if (r.started) toast(`Next up: ${r.started.title} — Council opened`);
      else if (r.changed.length) toast(`${r.changed.length} item(s) moved`);
      if (r.pr_error) toast(`PR check skipped: ${r.pr_error}`, "err");
    });

  // Sync once per repo when the board opens with items: picks up merged PRs and opens the next Council.
  useEffect(() => {
    if (!repo || !items.length || synced.current === repo) return;
    synced.current = repo;
    void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per repo
  }, [repo, items.length]);

  const done = items.filter((i) => i.status === "done").length;
  const cost = items.reduce((a, i) => a + i.cost_usd, 0);
  const phases = [...new Set(items.map((i) => i.phase))];

  return (
    <Card className="mt-6 space-y-4">
      <div>
        <h2 className="font-bold">D · Roadmap</h2>
        <p className="text-xs text-muted">
          Reads the repo’s ROADMAP.md. Each item gets a Council; code items go to the agent as a draft PR, items about money or people get a plan only. When a PR is merged, the next item’s Council opens. You finalize and you merge.
        </p>
      </div>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <Field label="Repo">
          <Input value={repoText} onChange={(e) => setRepoText(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
        <Button disabled={!repo || busy !== null} onClick={() => void act("import", () => api("/api/roadmap/import", { body: { repo } }).then((r) => toast(`Imported ${(r as { added: number }).added} new item(s)`)))}>
          {busy === "import" ? "Reading…" : items.length ? "Re-import" : "Import"}
        </Button>
      </div>
      {!cfg.data?.fanout_enabled && <p className="text-xs text-partial">Auto mode is off: Councils will need pasted answers.</p>}
      {!cfg.data?.agent_enabled && <p className="text-xs text-partial">Agent is off (no KAI_GITHUB_TOKEN): code items stop after the Council.</p>}
      <ErrorNote error={err ?? q.error} />

      {items.length > 0 && (
        <>
          <div>
            <div className="flex items-baseline justify-between text-xs text-muted">
              <span className="tnum font-mono">
                {done}/{items.length} done
              </span>
              <span className="tnum font-mono">${cost.toFixed(3)} models</span>
            </div>
            <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {items.map((i) => (
                <span key={i.id} className={`flex-1 ${DOT[i.status]}`} />
              ))}
            </div>
          </div>
          <ol className="space-y-2">
            {phases.map((ph) =>
              items
                .filter((i) => i.phase === ph)
                .map((i) => (
                  <li key={i.id} className="rounded-xl border border-line bg-well p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-muted">{i.phase}</span>
                      <span className="flex items-center gap-1.5 text-xs">
                        <span className={`h-1.5 w-1.5 rounded-full ${DOT[i.status]}`} aria-hidden="true" />
                        {LABEL[i.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 font-semibold">{i.title}</p>
                    {i.detail && <p className="mt-0.5 text-xs text-muted">{i.detail}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge className="border border-line text-muted">{i.kind === "code" ? "code → draft PR" : "human · plan only"}</Badge>
                      {i.code && <span className="font-mono text-[11px] text-muted">{i.code}</span>}
                      {i.cost_usd > 0 && <span className="tnum font-mono text-[11px] text-muted">${i.cost_usd.toFixed(3)}</span>}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {i.session_id ? (
                        <Link href={`/council?id=${i.session_id}`} className="inline-flex min-h-tap items-center justify-center rounded-xl border border-line text-sm font-semibold">
                          Open Council
                        </Link>
                      ) : (
                        <Button
                          tone="ghost"
                          disabled={busy !== null || i.status === "done"}
                          onClick={() => void act(i.id, async () => router.push(`/council?id=${(await api<{ session_id: string }>("/api/roadmap/start", { body: { item_id: i.id } })).session_id}`))}
                        >
                          Start Council
                        </Button>
                      )}
                      {i.pr_url ? (
                        <a href={i.pr_url} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center justify-center rounded-xl border border-line text-sm font-semibold">
                          Open PR
                        </a>
                      ) : i.status === "done" ? (
                        <Button tone="ghost" disabled={busy !== null} onClick={() => void act(i.id, () => api("/api/roadmap/mark", { body: { item_id: i.id, status: "todo" } }))}>
                          Reopen
                        </Button>
                      ) : (
                        <Button tone="ghost" disabled={busy !== null} onClick={() => void act(i.id, () => api("/api/roadmap/mark", { body: { item_id: i.id, status: "done" } }))}>
                          Mark done
                        </Button>
                      )}
                    </div>
                  </li>
                )),
            )}
          </ol>
          <Button tone="ghost" className="w-full" disabled={busy !== null} onClick={() => void sync()}>
            {busy === "sync" ? "Checking PRs…" : "Check progress"}
          </Button>
          <p className="text-[11px] text-muted">{ROADMAP_STATUSES.map((s) => LABEL[s]).join(" → ")}</p>
        </>
      )}
    </Card>
  );
}
