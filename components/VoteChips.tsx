"use client";
import type { VoteType } from "@/lib/types";

// Segmented control (v0.2). Selected state = raised thumb + colored label; never color alone.
const ON: Record<VoteType, string> = {
  Agree: "bg-card text-agree shadow-sm",
  Partial: "bg-card text-partial shadow-sm",
  Dissent: "bg-dissent/15 text-dissent",
};

export function VoteChips({ model, value, disabled, onPick }: { model: string; value: VoteType | null; disabled?: boolean; onPick: (v: VoteType) => void }) {
  return (
    <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-line bg-well p-1" role="group" aria-label={`Vote on ${model}`}>
      {(["Agree", "Partial", "Dissent"] as const).map((v) => (
        <button
          key={v}
          type="button"
          disabled={disabled}
          aria-pressed={value === v}
          aria-label={`${v} with ${model}`}
          onClick={() => onPick(v)}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition disabled:opacity-40 ${value === v ? ON[v] : "text-muted"}`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
