// Knowledge graph: every finalized Council becomes edges between a decision and its topics, sources,
// repo and seats. Recall pulls related past decisions into new prompts. Pure + isomorphic.
import type { CouncilCard, CouncilSession } from "./types";

export type NodeKind = "decision" | "topic" | "source" | "repo" | "seat";
export type Rel = "about" | "cites" | "targets" | "agreed" | "partial" | "dissented";

export interface Edge {
  src_kind: NodeKind;
  src: string;
  rel: Rel;
  dst_kind: NodeKind;
  dst: string;
  session_id: string;
}

const STOP = new Set(
  "this that with from have what which when where will would should could about into your their there them they then than just like make more most much also been being does done each even only other over same some such very want need here using used use the and for are but not you all any can her was one our out his has how its may new now see two way who did get got let put say she too yes no".split(" "),
);

/** Topic terms: lowercase words ≥ 4 letters, stopwords removed, most frequent first. */
export function extractTerms(text: string, max = 12): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().replace(/https?:\/\/\S+/g, " ").match(/[a-z][a-z0-9-]{3,}/g) ?? []) {
    if (STOP.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([w]) => w);
}

const VOTE_REL: Record<string, Rel> = { Agree: "agreed", Partial: "partial", Dissent: "dissented" };

export function buildEdges(session: CouncilSession, cards: CouncilCard[]): Edge[] {
  const d = { src_kind: "decision" as const, src: session.id, session_id: session.id };
  const f = session.final_answer;
  const edges: Edge[] = extractTerms(`${session.question}\n${f?.title ?? ""}\n${f?.summary ?? ""}`).map((t) => ({ ...d, rel: "about", dst_kind: "topic", dst: t }));
  for (const url of new Set([...(f?.sources ?? []), ...cards.flatMap((c) => c.sources)])) edges.push({ ...d, rel: "cites", dst_kind: "source", dst: url });
  if (session.repo) edges.push({ ...d, rel: "targets", dst_kind: "repo", dst: session.repo });
  for (const c of cards) {
    const rel = c.vote ? VOTE_REL[c.vote] : undefined;
    if (rel) edges.push({ src_kind: "seat", src: c.model, rel, dst_kind: "decision", dst: session.id, session_id: session.id });
  }
  return edges;
}

/** Past finalized decisions sharing the most topics (or the same repo) with a new question. */
export function relatedDecisions(input: { question: string; repo?: string | null }, edges: Array<{ rel: string; dst: string; session_id: string }>, sessions: CouncilSession[], k = 3): Array<{ session: CouncilSession; score: number; shared: string[] }> {
  const terms = new Set(extractTerms(input.question, 20));
  const bySession = new Map<string, { score: number; shared: string[] }>();
  for (const e of edges) {
    const hit = (e.rel === "about" && terms.has(e.dst)) || (e.rel === "targets" && input.repo && e.dst === input.repo);
    if (!hit) continue;
    const cur = bySession.get(e.session_id) ?? { score: 0, shared: [] };
    cur.score += e.rel === "targets" ? 2 : 1;
    cur.shared.push(e.dst);
    bySession.set(e.session_id, cur);
  }
  return sessions
    .filter((s) => s.status === "finalized" && s.final_answer && bySession.has(s.id))
    .map((s) => ({ session: s, ...(bySession.get(s.id) as { score: number; shared: string[] }) }))
    .sort((a, b) => b.score - a.score || b.session.created_at.localeCompare(a.session.created_at))
    .slice(0, k);
}

/** Prompt section with prior decisions, outcome-aware so models learn from what failed. */
export function memoryBlock(related: ReturnType<typeof relatedDecisions>): string | null {
  if (!related.length) return null;
  const lines = related.map(({ session: s }) => {
    const f = s.final_answer;
    const outcome = s.outcome === "worked" ? " — outcome: WORKED" : s.outcome === "failed" ? " — outcome: FAILED, do not repeat blindly" : "";
    return `- ${s.code}: ${f?.title}${outcome}\n  ${(f?.summary ?? "").replace(/\s+/g, " ").slice(0, 300)}`;
  });
  return `## Prior Council decisions (KAI memory)\n${lines.join("\n")}`;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Text that represents a decision in memory. */
export const decisionText = (s: Pick<CouncilSession, "question" | "final_answer">) => `${s.question}\n${s.final_answer?.title ?? ""}\n${s.final_answer?.summary ?? ""}`.slice(0, 4000);

/**
 * Recall = keyword/repo matches ∪ meaning matches (cosine ≥ minCos). Meaning wins ties, so a decision worded
 * differently ("zero" vs "shunya") is still found. Without embeddings this is plain keyword recall.
 */
export function mergeRecall(keyword: ReturnType<typeof relatedDecisions>, queryVec: number[] | null, sessions: CouncilSession[], k = 3, minCos = 0.55): ReturnType<typeof relatedDecisions> {
  const by = new Map(keyword.map((r) => [r.session.id, { ...r, cos: 0 }]));
  if (queryVec) {
    for (const s of sessions) {
      if (s.status !== "finalized" || !s.final_answer || !s.embedding?.length) continue;
      const c = cosine(queryVec, s.embedding);
      if (c < minCos) continue;
      const cur = by.get(s.id) ?? { session: s, score: 0, shared: [], cos: 0 };
      cur.cos = c;
      by.set(s.id, cur);
    }
  }
  return [...by.values()]
    .sort((a, b) => b.cos + b.score / 10 - (a.cos + a.score / 10))
    .slice(0, k)
    .map(({ session, score, shared }) => ({ session, score, shared }));
}
