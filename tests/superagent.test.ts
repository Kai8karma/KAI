import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRepoContext, parseRepo } from "../lib/repo.ts";
import { buildEdges, extractTerms, memoryBlock, relatedDecisions } from "../lib/graph.ts";
import { rankByScore, seatScores } from "../lib/calibration.ts";
import type { CouncilCard, CouncilSession } from "../lib/types.ts";

const session = (over: Partial<CouncilSession>): CouncilSession => ({
  id: "s1", code: "COUNCIL-2026-12-12-001", question: "Q", link: null, goal: "Build", master_context_id: null, prompt_version: "v1",
  status: "finalized", final_answer: null, dissent_log: "", created_at: "2026-12-12T00:00:00Z", finalized_at: null, ...over,
});
const card = (over: Partial<CouncilCard>): CouncilCard => ({
  id: "c", session_id: "s1", model: "claude", answer: "a", confidence: 50, vote: null, dissent_reason: "", sources: [], mode: "api",
  prompt_version: "v1", created_at: "2026-12-12T00:00:00Z", updated_at: "2026-12-12T00:00:00Z", ...over,
} as CouncilCard);

test("parseRepo accepts owner/name and GitHub URLs, rejects junk", () => {
  assert.equal(parseRepo("Kai8karma/sanatan-science-revival"), "Kai8karma/sanatan-science-revival");
  assert.equal(parseRepo("https://github.com/Kai8karma/KAI/tree/main/lib"), "Kai8karma/KAI");
  assert.equal(parseRepo("https://github.com/Kai8karma/KAI.git"), "Kai8karma/KAI");
  assert.equal(parseRepo("https://gitlab.com/a/b"), null);
  assert.equal(parseRepo("a/.."), null);
  assert.equal(parseRepo(""), null);
});

test("formatRepoContext bounds the README and file list", () => {
  const t = formatRepoContext({ repo: "a/b", description: null, default_branch: "main", readme: "x".repeat(9000), paths: Array.from({ length: 300 }, (_, i) => `f${i}`), issues: [], commits: [] });
  assert.ok(t.includes("[truncated]"));
  assert.ok(t.includes("first 150"));
  assert.ok(!t.includes("f200"));
});

test("extractTerms drops stopwords and URLs, ranks by frequency", () => {
  assert.deepEqual(extractTerms("Should the logo logo use gradient? https://ex.com/logo-page this that", 3), ["logo", "gradient"]);
});

test("buildEdges links decision to topics, sources, repo and seat votes", () => {
  const s = session({ question: "Redesign the logo gradient", repo: "a/b", final_answer: { title: "Keep logo", summary: "Gradient stays", risks: "", next_steps: "", sources: ["https://ex.com"] } });
  const e = buildEdges(s, [card({ vote: "Agree" }), card({ id: "c2", model: "gemini", vote: "Dissent" })]);
  assert.ok(e.some((x) => x.rel === "about" && x.dst === "logo"));
  assert.ok(e.some((x) => x.rel === "cites" && x.dst === "https://ex.com"));
  assert.ok(e.some((x) => x.rel === "targets" && x.dst === "a/b"));
  assert.ok(e.some((x) => x.src === "gemini" && x.rel === "dissented"));
});

test("relatedDecisions + memoryBlock recall past decisions with outcomes", () => {
  const past = session({ question: "Redesign the logo gradient", outcome: "failed", final_answer: { title: "Neon logo", summary: "Go neon", risks: "", next_steps: "", sources: [] } });
  const other = session({ id: "s2", question: "Pricing for India", final_answer: { title: "Price", summary: "₹399", risks: "", next_steps: "", sources: [] } });
  const edges = [...buildEdges(past, []), ...buildEdges(other, [])];
  const r = relatedDecisions({ question: "New logo gradient ideas?" }, edges, [past, other]);
  assert.equal(r.length, 1);
  assert.equal(r[0]?.session.id, "s1");
  assert.ok(memoryBlock(r)?.includes("FAILED"));
  assert.equal(memoryBlock([]), null);
});

test("seatScores rewards agreeing with what worked and dissenting from what failed", () => {
  const sessions = [session({ id: "w", outcome: "worked" }), session({ id: "f", outcome: "failed" }), session({ id: "n" })];
  const cards = [
    card({ session_id: "w", model: "claude", vote: "Agree" }),
    card({ session_id: "f", model: "claude", vote: "Dissent" }),
    card({ session_id: "w", model: "grok", vote: "Dissent" }),
    card({ session_id: "f", model: "grok", vote: "Agree" }),
    card({ session_id: "n", model: "grok", vote: "Agree" }),
  ];
  const s = seatScores(sessions, cards);
  assert.equal(s.claude?.right, 2);
  assert.equal(s.grok?.judged, 2);
  assert.equal(s.grok?.right, 0);
  assert.deepEqual(rankByScore(["grok", "gemini", "claude"], (x) => x, s), ["claude", "gemini", "grok"]);
  assert.deepEqual(rankByScore(["grok", "claude"], (x) => x, null), ["grok", "claude"]);
});

import { cosine, mergeRecall } from "../lib/graph.ts";

test("mergeRecall finds a differently-worded decision by meaning, keeps keyword hits", () => {
  const fin = (id: string, emb: number[] | null) => session({ id, embedding: emb, final_answer: { title: id, summary: "", risks: "", next_steps: "", sources: [] } });
  const a = fin("shunya", [1, 0, 0]);
  const b = fin("pricing", [0, 1, 0]);
  const c = fin("keyword-only", null);
  assert.ok(Math.abs(cosine([1, 0], [1, 0]) - 1) < 1e-9);
  const kw = [{ session: c, score: 2, shared: ["zero"] }];
  const r = mergeRecall(kw, [0.9, 0.1, 0], [a, b, c]);
  assert.deepEqual(r.map((x) => x.session.id), ["shunya", "keyword-only"]);
  assert.deepEqual(mergeRecall(kw, null, [a, b, c]).map((x) => x.session.id), ["keyword-only"]);
});
