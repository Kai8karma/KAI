import { test } from "node:test";
import assert from "node:assert/strict";
import { redactForFreeTier, containsSecret, describeRedaction } from "../lib/redact.ts";

test("redacts emails, keys, urls", () => {
  const key = "sk-ant-" + "a".repeat(30);
  const r = redactForFreeTier(`mail me at someone@corp.com, key ${key}, see https://prod.corp.com/x`);
  assert.equal(r.count, 3);
  assert.ok(!r.text.includes("someone@corp.com"));
  assert.ok(!r.text.includes(key));
  assert.ok(!r.text.includes("prod.corp.com"));
  assert.equal(describeRedaction(r).startsWith("Redacted 3 items"), true);
});

// Built at runtime so secret scanners do not flag an obviously fake fixture.
const FAKE_VALUE = "abcdef12345" + "x".repeat(1);

test("keeps secret name, drops value", () => {
  const r = redactForFreeTier(`OPENROUTER_API_KEY=${FAKE_VALUE}`);
  assert.equal(r.text, "OPENROUTER_API_KEY=[REDACTED]");
});

test("private key block", () => {
  const dash = "-".repeat(5);
  const block = `${dash}BEGIN RSA PRIVATE KEY${dash}\nMIIabc\n${dash}END RSA PRIVATE KEY${dash}`;
  const r = redactForFreeTier(`x ${block} y`);
  assert.equal(r.byKind.private_key, 1);
  assert.ok(containsSecret(block));
});

test("leaves plain prose and localhost alone", () => {
  const s = "Compare Claude Pro vs Google AI Pro for drafting. Dev at http://localhost:3000 costs ₹1,999.";
  const r = redactForFreeTier(s);
  assert.equal(r.count, 0);
  assert.equal(r.text, s);
  assert.equal(containsSecret(s), false);
});

test("public research links survive; other URLs do not", () => {
  const r = redactForFreeTier("https://doi.org/10.1/x https://arxiv.org/abs/1 https://en.wikipedia.org/wiki/Zero https://web.archive.org/web/1/x https://github.com/me/private https://doi.org.evil.com/x");
  assert.ok(r.text.includes("https://doi.org/10.1/x"));
  assert.ok(r.text.includes("https://arxiv.org/abs/1"));
  assert.ok(r.text.includes("https://en.wikipedia.org/wiki/Zero"));
  assert.ok(r.text.includes("https://web.archive.org/web/1/x"));
  assert.equal(r.byKind.url, 2);
});
