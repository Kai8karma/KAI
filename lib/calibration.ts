// RSI data loop: when you mark a finalized decision as worked/failed, every seat that voted on it is
// scored. A seat was right if it agreed with a decision that worked or dissented from one that failed.
// The ask router then puts proven seats first. Pure + isomorphic.
import type { CouncilCard, CouncilSession } from "./types";

export interface SeatScore {
  model: string;
  judged: number;
  right: number;
  score: number; // Laplace-smoothed: (right + 1) / (judged + 2); 0.5 with no data
}

export function seatScores(sessions: CouncilSession[], cards: CouncilCard[]): Record<string, SeatScore> {
  const outcome = new Map(sessions.filter((s) => s.outcome === "worked" || s.outcome === "failed").map((s) => [s.id, s.outcome]));
  const acc: Record<string, { judged: number; right: number }> = {};
  for (const c of cards) {
    const o = outcome.get(c.session_id);
    if (!o || !c.vote) continue;
    const a = (acc[c.model] ??= { judged: 0, right: 0 });
    a.judged += 1;
    a.right += c.vote === "Partial" ? 0.5 : (o === "worked") === (c.vote === "Agree") ? 1 : 0;
  }
  return Object.fromEntries(Object.entries(acc).map(([model, a]) => [model, { model, ...a, score: (a.right + 1) / (a.judged + 2) }]));
}

/** Stable re-order: higher score first; seats with no record keep 0.5 and their original order. */
export function rankByScore<T extends string>(seats: T[], modelOf: (s: T) => string, scores: Record<string, SeatScore> | null | undefined): T[] {
  if (!scores || !Object.keys(scores).length) return seats;
  return seats
    .map((s, i) => ({ s, i, v: scores[modelOf(s)]?.score ?? 0.5 }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .map((x) => x.s);
}
