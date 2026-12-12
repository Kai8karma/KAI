import { test } from "node:test";
import assert from "node:assert/strict";
import { routeAsk, availableSeats, orderSeats } from "../lib/askRouter.ts";
import type { Subscription } from "../lib/types.ts";

const sub = (name: string, status: Subscription["status"] = "Active"): Subscription => ({
  id: crypto.randomUUID(), name, type: "AI", cost_monthly: 0, currency: "USD", plan: "", model: "", image_capability: "none",
  thinking_images: false, ads: false, deep_research: false, status, value_score: 3, duplicate_of: null, last_used: null,
  jobs: "", client_pays: false, notes: "", created_at: "",
});
const mesh = [sub("Claude Pro"), sub("Google AI Pro"), sub("ChatGPT Go")];

test("build goal → Claude + ChatGPT first", () => {
  const r = routeAsk({ question: "Refactor the finalize route", goal: "Build", subs: mesh });
  assert.equal(r.kind, "build");
  assert.deepEqual(r.seats.slice(0, 2), ["claude", "chatgpt"]);
});

test("YouTube link → Gemini first", () => {
  const r = routeAsk({ question: "Summarize this", link: "https://www.youtube.com/watch?v=abc", goal: "Research", subs: mesh });
  assert.equal(r.kind, "video");
  assert.equal(r.seats[0], "gemini");
});

test("fact-check → DeepSeek, Claude, Grok", () => {
  const r = routeAsk({ question: "Is this true that churn fell 40%?", goal: "Research", subs: mesh });
  assert.deepEqual(r.seats, ["deepseek", "claude", "grok"]);
});

test("paid seats need a live Mesh row; free seats always available", () => {
  assert.deepEqual(availableSeats([sub("Claude Pro")]).sort(), ["claude", "deepseek", "gemma", "grok", "openrouter", "vision"]);
  assert.ok(!availableSeats([sub("ChatGPT Go", "Cancelled")]).includes("chatgpt"));
  const r = routeAsk({ question: "Write a LinkedIn hook", goal: "Repurpose", subs: [sub("Claude Pro")] });
  assert.ok(!r.seats.includes("chatgpt"));
  assert.ok(r.seats.length >= 2);
});

test("private data → free seats dropped, still >= 2 seats", () => {
  const r = routeAsk({ question: "Fact-check this email from jane@acme.com about pricing", goal: "Research", subs: mesh });
  assert.equal(r.privateData, true);
  assert.ok(r.seats.every((s) => !["deepseek", "grok", "openrouter"].includes(s)), r.seats.join());
  assert.ok(r.seats.length >= 2);
  assert.match(r.reason, /Private data/);
});

test("keypad order puts suggestions first and keeps all 6", () => {
  const o = orderSeats(["grok", "claude"]);
  assert.deepEqual(o.slice(0, 2), ["grok", "claude"]);
  assert.equal(new Set(o).size, 8);
});
