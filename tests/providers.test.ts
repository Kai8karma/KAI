import { test } from "node:test";
import assert from "node:assert/strict";
import { availableProviders, modelFor, pickModel, PROVIDERS, servedLabel, shouldFallback, WORKERS_AI_SEAT } from "../lib/providers.ts";
import { MODELS } from "../lib/council.ts";

test("only providers with a key (plus Workers AI when bound) are used, in order", () => {
  assert.deepEqual(availableProviders({}, false).map((p) => p.id), []);
  assert.deepEqual(availableProviders({}, true).map((p) => p.id), ["workers_ai"]);
  assert.deepEqual(availableProviders({ HF_TOKEN: "x", GROQ_API_KEY: "y" }, true).map((p) => p.id), ["groq", "huggingface", "workers_ai"]);
});

test("fallback on credits, limits, auth, outages, timeouts; not on bad input", () => {
  for (const m of ["OpenRouter credits exhausted", "Rate limited", "HTTP 503", "HTTP 401", "Timed out (60s)", "Empty response", "Ran out of tokens before answering", "Model X is not available on the Workers Free plan"]) assert.ok(shouldFallback(m), m);
  assert.ok(!shouldFallback("HTTP 400"));
});

test("pickModel skips embeddings/guards and prefers known chat families, rotating by seat", () => {
  const ids = ["nvidia/nv-embedqa-mistral-7b-v2", "llama-guard-4", "qwen-3-32b", "openai/gpt-oss-120b", "whisper-large-v3"];
  assert.equal(pickModel(ids), "openai/gpt-oss-120b");
  assert.equal(pickModel(ids, 1), "qwen-3-32b");
  assert.equal(pickModel(["whisper"]), null);
});

test("modelFor: env override > verified list (rotated) > discovered", () => {
  const hf = PROVIDERS.find((p) => p.id === "huggingface")!;
  const groq = PROVIDERS.find((p) => p.id === "groq")!;
  assert.equal(modelFor(hf, 1, {}, null), "deepseek-ai/DeepSeek-V4.1-Flash");
  assert.equal(modelFor(hf, 0, { HF_MODEL: "my/model" }, null), "my/model");
  assert.equal(modelFor(groq, 0, { GROQ_MODEL: "llama-x" }, null), "llama-x");
  assert.equal(modelFor(groq, 0, {}, ["llama-3.3-70b-versatile", "whisper-large-v3"]), "llama-3.3-70b-versatile");
  assert.equal(modelFor(groq, 0, {}, null), null);
});

test("every seat has a free Workers AI model; labels are honest", () => {
  for (const m of MODELS) assert.ok(WORKERS_AI_SEAT[m.id].startsWith("@cf/"));
  assert.equal(servedLabel({ label: "Workers AI" }, "@cf/openai/gpt-oss-120b"), "Workers AI · openai/gpt-oss-120b");
});
