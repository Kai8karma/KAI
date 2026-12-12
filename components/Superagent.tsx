"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { MODELS } from "@/lib/council";
import { useConfig, useMemory } from "@/lib/hooks";
import { useUi } from "@/lib/store";
import type { SessionDetail } from "@/lib/types";
import { Button, Card } from "./ui";

/** RSI data loop + executor, shown on a finalized decision. */
export function AfterDecision({ detail }: { detail: SessionDetail }) {
  const s = detail.session;
  const qc = useQueryClient();
  const toast = useUi((x) => x.toast);
  const cfg = useConfig();
  const [busy, setBusy] = useState(false);
  const call = async (path: string, body: object, done: string) => {
    setBusy(true);
    try {
      await api(path, { body });
      toast(done);
      await qc.invalidateQueries({ queryKey: ["council"] });
      await qc.invalidateQueries({ queryKey: ["memory"] });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "err");
    } finally {
      setBusy(false);
    }
  };
  if (s.status !== "finalized") return null;
  const agentOn = Boolean(cfg.data?.agent_enabled);

  return (
    <Card className="space-y-3">
      <div>
        <p className="text-sm font-semibold">Did it work?</p>
        <p className="text-xs text-muted">Your answer scores every seat that voted. Seats that are right more often get asked first next time.</p>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-line bg-well p-1">
          {([
            ["worked", "Worked"],
            ["failed", "Didn’t"],
            [null, "Not yet"],
          ] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              disabled={busy}
              aria-pressed={(s.outcome ?? null) === v}
              onClick={() => void call("/api/council/outcome", { session_id: s.id, outcome: v }, v ? `Marked ${label.toLowerCase()} · seats rescored` : "Outcome cleared")}
              className={`min-h-[40px] rounded-lg text-xs font-semibold ${(s.outcome ?? null) === v ? "bg-card text-fg shadow-sm" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {s.repo && (
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-sm font-semibold">Build it</p>
          <p className="text-xs text-muted">
            Sends this plan to the agent in <span className="font-mono">{s.repo}</span>. Claude Code makes the changes, runs the tests and opens a <b>draft PR</b>. Nothing merges until you merge it.
          </p>
          {s.agent_run && (
            <a className="block text-xs underline" href={s.agent_run.url} target="_blank" rel="noreferrer">
              Sent {new Date(s.agent_run.at).toLocaleString()} · open the run
            </a>
          )}
          <Button className="w-full" disabled={busy || !agentOn} onClick={() => void call("/api/agent/dispatch", { session_id: s.id }, "Agent started · draft PR in a few minutes")}>
            {agentOn ? (s.agent_run ? "Send to agent again" : "Send to agent → draft PR") : "Agent off (set KAI_GITHUB_TOKEN)"}
          </Button>
        </div>
      )}
    </Card>
  );
}

const label = (model: string) => MODELS.find((m) => m.model === model)?.label ?? model;

/** Knowledge graph + seat track record at a glance. */
export function MemoryPanel() {
  const m = useMemory().data;
  if (!m || m.decisions === 0) return null;
  return (
    <Card className="mb-6 space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">Memory</h2>
        <span className="tnum font-mono text-xs text-muted">
          {m.decisions} decisions · {m.edges} links · {m.judged} judged
        </span>
      </div>
      {m.topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Top topics">
          {m.topics.map((t) => (
            <span key={t.key} className="rounded-full border border-line px-2.5 py-1 text-xs">
              {t.key} <span className="tnum font-mono text-muted">{t.n}</span>
            </span>
          ))}
        </div>
      )}
      {m.repos.length > 0 && <p className="font-mono text-xs text-muted">Repos: {m.repos.map((r) => `${r.key} (${r.n})`).join(" · ")}</p>}
      {m.scores.length > 0 ? (
        <table className="w-full text-sm">
          <caption className="mb-1 text-left text-xs text-muted">Seat track record (right / judged)</caption>
          <tbody>
            {m.scores.map((s) => (
              <tr key={s.model} className="border-t border-line">
                <td className="py-1.5">{label(s.model)}</td>
                <td className="tnum py-1.5 text-right font-mono text-xs text-muted">
                  {s.right}/{s.judged}
                </td>
                <td className="tnum py-1.5 text-right font-mono">{Math.round(s.score * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-xs text-muted">Mark finalized decisions as worked or not to start scoring seats.</p>
      )}
    </Card>
  );
}
