import { test } from "node:test";
import assert from "node:assert/strict";
import { meshTotals, findDuplicates, toCsv, usesFor, subForModel, formatTotals } from "../lib/mesh.ts";
import type { Subscription } from "../lib/types.ts";

const sub = (p: Partial<Subscription>): Subscription => ({
  id: crypto.randomUUID(), name: "S", type: "AI", cost_monthly: 0, currency: "USD", plan: "", model: "",
  image_capability: "none", thinking_images: false, ads: false, deep_research: false, status: "Active", value_score: 3, duplicate_of: null,
  last_used: null, jobs: "", client_pays: false, notes: "", created_at: "", ...p,
});

const seed = [
  sub({ name: "Claude Pro", cost_monthly: 20, jobs: "reasoning, drafting, code review" }),
  sub({ name: "Google AI Pro", cost_monthly: 19.99, jobs: "research, multimodal, ui/ux" }),
  sub({ name: "OpenRouter", jobs: "api fan-out, free models" }),
  sub({ name: "Meta AI", jobs: "social signals, quick variants, captions" }),
];
const go = sub({ name: "ChatGPT Go", plan: "Go", model: "GPT-6 Luna", cost_monthly: 399, currency: "INR", image_capability: "more", ads: true, jobs: "infographics, quick answers" });

test("seed AI-only total is $39.99", () => {
  assert.equal(meshTotals(seed, 200).ai_total, 39.99);
  assert.equal(meshTotals(seed, 200).budget_left, 160.01);
});

test("client-paid and infra are excluded from AI total", () => {
  const t = meshTotals([...seed, sub({ name: "Clay", type: "Tool", cost_monthly: 149, client_pays: true }), sub({ name: "VPS", type: "Infra", cost_monthly: 6 })], 200);
  assert.equal(t.ai_total, 39.99);
  assert.deepEqual(t.client_totals, { USD: 149 });
});

test("duplicate detector: seed clean, overlap flagged", () => {
  assert.equal(findDuplicates(seed).length, 0);
  const d = findDuplicates([...seed, sub({ name: "ChatGPT Plus", cost_monthly: 20, jobs: "drafting, images" })]);
  assert.equal(d.length, 1);
  assert.match(d[0]?.reason ?? "", /drafting/);
});

test("uses + csv", () => {
  assert.equal(usesFor(seed[0]!, [{ model: "claude" }, { model: "gemini" }]), 1);
  assert.match(toCsv(seed), /^Name,Type/);
});

test("currencies kept separate: $39.99 + ₹399, budget compares USD only", () => {
  const t = meshTotals([...seed, go], 200);
  assert.equal(t.ai_total, 39.99);
  assert.deepEqual(t.ai_totals, { USD: 39.99, INR: 399 });
  assert.equal(t.ai_total_label, "$39.99 + ₹399.00");
  assert.equal(t.budget_left, 160.01);
  // Go on the ₹0 promo → total collapses back to $39.99
  assert.equal(meshTotals([...seed, { ...go, cost_monthly: 0 }], 200).ai_total_label, "$39.99");
  // A Plus user in USD just adds up
  assert.equal(formatTotals(meshTotals([...seed, sub({ name: "ChatGPT Plus", cost_monthly: 20 })], 200).ai_totals), "$59.99");
});

test("Council seat → Mesh row (model + plan never hardcoded)", () => {
  assert.equal(subForModel("chatgpt", [...seed, go])?.model, "GPT-6 Luna");
  assert.equal(subForModel("gemini", seed)?.name, "Google AI Pro");
  assert.equal(subForModel("grok", seed), undefined);
  assert.equal(subForModel("chatgpt", [{ ...go, status: "Cancelled" }]), undefined);
});
