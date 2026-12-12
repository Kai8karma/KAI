"use client";
import { useEffect, useState } from "react";
import { useMesh } from "@/lib/hooks";
import { subForModel } from "@/lib/mesh";
import type { CouncilCard as Card, VoteType } from "@/lib/types";
import { Button, Collapsible, Input, Textarea } from "./ui";
import { VoteChips } from "./VoteChips";

interface Props {
  card: Card;
  locked: boolean;
  onVote: (vote: VoteType, reason: string) => Promise<void>;
  onEdit: (patch: { answer?: string; confidence?: number; sources?: string[] }) => Promise<void>;
  onDelete?: () => Promise<void>;
}

/** Model badge top-left, vote chips top-right, answer middle (editable), confidence slider, sources as chips. */
export function CouncilCard({ card, locked, onVote, onEdit, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState(card.answer);
  const [conf, setConf] = useState(card.confidence);
  const [dissenting, setDissenting] = useState(false);
  const [reason, setReason] = useState(card.dissent_reason);
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setConf(card.confidence), [card.confidence]);
  // Model + plan come from the Mesh row behind this seat, never hardcoded.
  const sub = subForModel(card.model, useMesh().data?.subscriptions ?? []);
  const planLabel = sub ? [sub.model, sub.plan].filter(Boolean).join(" / ") : "";

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={`flex h-full min-w-0 flex-col gap-3 rounded-card border bg-card p-4 ${card.vote === "Dissent" ? "border-line border-l-2 border-l-dissent" : "border-line"}`}>
      <header className="flex flex-col gap-2">
        <div className="min-w-0">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-fg">{card.model}</span>
          {planLabel && <span className="ml-1.5 text-[11px] text-muted">{planLabel}</span>}
          <p className="mt-1 text-[11px] text-muted">
            {card.mode} · prompt {card.prompt_version} · {new Date(card.created_at).toLocaleString()}
          </p>
        </div>
        <VoteChips model={card.model} value={card.vote} disabled={locked || busy} onPick={(v) => (v === "Dissent" ? setDissenting(true) : void run(() => onVote(v, "")))} />
      </header>

      {(dissenting || card.vote === "Dissent") && !locked && (
        <form
          className="space-y-2 rounded-xl border border-dissent/40 bg-dissent/10 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await onVote("Dissent", reason.trim());
              setDissenting(false);
            });
          }}
        >
          <label className="text-xs font-semibold text-dissent" htmlFor={`d-${card.id}`}>
            Dissent reason (required)
          </label>
          <Textarea id={`d-${card.id}`} rows={2} className="min-h-[64px]" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong or unsupported?" />
          <Button type="submit" tone="danger" className="w-full" disabled={busy || !reason.trim()}>
            Save dissent
          </Button>
        </form>
      )}
      {card.vote === "Dissent" && locked && <p className="text-sm text-dissent">Dissent: {card.dissent_reason}</p>}

      <div className="min-w-0 flex-1">
        {editing ? (
          <div className="space-y-2">
            <Textarea rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label={`${card.model} answer`} />
            <div className="grid grid-cols-2 gap-2">
              <Button tone="ghost" onClick={() => (setAnswer(card.answer), setEditing(false))}>
                Cancel
              </Button>
              <Button disabled={busy || !answer.trim()} onClick={() => void run(async () => (await onEdit({ answer }), setEditing(false)))}>
                Save
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Collapsible text={card.answer} lines={5} />
            {!locked && (
              <div className="flex gap-4">
                <button type="button" className="min-h-tap text-sm font-semibold text-muted underline" onClick={() => setEditing(true)}>
                  Edit answer
                </button>
                {onDelete && (
                  <button
                    type="button"
                    className="min-h-tap text-sm font-semibold text-dissent underline"
                    onClick={() => window.confirm(`Delete this ${card.model} card? Use this for answers pasted by mistake.`) && void run(onDelete)}
                  >
                    Delete card
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <label className="block">
        <span className="flex justify-between text-xs text-muted">
          <span>Confidence</span>
          <span className="font-mono font-semibold text-fg tnum">{conf}</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={conf}
          disabled={locked}
          onChange={(e) => setConf(Number(e.target.value))}
          onPointerUp={() => conf !== card.confidence && void onEdit({ confidence: conf })}
          onKeyUp={() => conf !== card.confidence && void onEdit({ confidence: conf })}
          className="w-full"
          aria-label={`${card.model} confidence`}
        />
      </label>

      <div className="flex flex-wrap gap-1.5">
        {card.sources.map((u) => (
          <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] max-w-full items-center truncate rounded-full border border-line px-2.5 text-xs text-cyan">
            {new URL(u).hostname}
          </a>
        ))}
        {!locked && (
          <form
            className="flex w-full gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^https?:\/\//.test(src.trim())) return;
              void run(async () => (await onEdit({ sources: [...card.sources, src.trim()] }), setSrc("")));
            }}
          >
            <Input type="url" placeholder="Add source URL" value={src} onChange={(e) => setSrc(e.target.value)} aria-label={`Add source to ${card.model}`} />
            <Button type="submit" tone="ghost" disabled={busy || !src.trim()}>
              Add
            </Button>
          </form>
        )}
      </div>
    </article>
  );
}
