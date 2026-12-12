import { test } from "node:test";
import assert from "node:assert/strict";
import { parseModelOutput, buildDissentLog, isAllowedModelId, sessionCode, suggestFinal } from "../lib/council.ts";
import type { CouncilCard } from "../lib/types.ts";

const card = (p: Partial<CouncilCard>): CouncilCard => ({
  id: "x", session_id: "s", model: "m", answer: "a", confidence: 50, vote: null, dissent_reason: "", sources: [],
  mode: "manual", prompt_version: "v1", created_at: "", updated_at: "", ...p,
});

test("parse structured output", () => {
  const p = parseModelOutput("ANSWER: Wait.\nCONFIDENCE: 82\nSOURCES:\nhttps://a.com/x\nhttps://b.com");
  assert.equal(p.answer, "Wait.");
  assert.equal(p.confidence, 82);
  assert.deepEqual(p.sources, ["https://a.com/x", "https://b.com"]);
});

test("unstructured output falls back", () => {
  const p = parseModelOutput("Just an answer");
  assert.equal(p.answer, "Just an answer");
  assert.equal(p.confidence, 50);
});

test("dissent log from votes, never empty", () => {
  assert.equal(buildDissentLog([card({ model: "gemini", vote: "Dissent", dissent_reason: "unsupported" })]), "- gemini: unsupported");
  assert.equal(buildDissentLog([card({ vote: "Agree" })]), "- No dissent recorded.");
});

test("auto-suggest final only on majority Agree", () => {
  const cards = [
    card({ model: "claude", vote: "Agree", confidence: 80, answer: "Do X.\n\nMore", sources: ["https://a.com"] }),
    card({ model: "gemini", vote: "Agree", confidence: 60 }),
    card({ model: "deepseek", vote: "Dissent", dissent_reason: "cost" }),
  ];
  const s = suggestFinal("Should we?", cards);
  assert.equal(s.final?.summary, "Do X.");
  assert.match(s.final?.risks ?? "", /deepseek dissents: cost/);
  assert.equal(suggestFinal("q", [card({ vote: "Agree" }), card({ vote: "Dissent", dissent_reason: "r" })]).final, null);
});

test("model allowlist: :free only, no ~latest, no arbitrary ids", () => {
  assert.ok(isAllowedModelId("google/gemma-4-31b-it:free"));
  assert.ok(isAllowedModelId("openrouter/free"));
  assert.ok(!isAllowedModelId("openai/gpt-x:batch"));
  assert.ok(!isAllowedModelId("anthropic/claude~latest"));
});

test("session code", () => {
  assert.equal(sessionCode(new Date("2026-12-12T05:00:00Z"), 1), "COUNCIL-2026-12-12-001");
});
