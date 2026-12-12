"use client";
import type { VoteType } from "@/lib/types";

const ON: Record<VoteType, string> = {
  Agree: "border-agree bg-agree/15 text-agree",
  Partial: "border-partial bg-partial/15 text-partial",
  Dissent: "border-dissent bg-dissent/15 text-dissent",
};

export function VoteChips({ model, value, disabled, onPick }: { model: string; value: VoteType | null; disabled?: boolean; onPick: (v: VoteType) => void }) {
  return (
    <div className="flex gap-1" role="group" aria-label={`Vote on ${model}`}>
      {(["Agree", "Partial", "Dissent"] as const).map((v) => (
        <button
          key={v}
          type="button"
          disabled={disabled}
          aria-pressed={value === v}
          aria-label={`${v} with ${model}`}
          onClick={() => onPick(v)}
          className={`min-h-tap rounded-full border px-2.5 text-xs font-semibold transition disabled:opacity-40 ${value === v ? ON[v] : "border-line text-muted"}`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
