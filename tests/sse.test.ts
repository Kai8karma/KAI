import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNdjson, parseSse, readChunk } from "../lib/sse.ts";

test("parseSse splits complete data lines, skips comments, keeps the partial tail", () => {
  const r = parseSse(': OPENROUTER PROCESSING\n\ndata: {"a":1}\r\n\ndata: [DONE]\ndata: {"par');
  assert.deepEqual(r.data, ['{"a":1}', "[DONE]"]);
  assert.equal(r.rest, 'data: {"par');
});

test("readChunk reads delta, cost, finish, errors", () => {
  assert.deepEqual(readChunk('{"choices":[{"delta":{"content":"Hi"},"finish_reason":null}]}'), { delta: "Hi", finish: undefined, cost: undefined });
  assert.equal(readChunk('{"choices":[{"delta":{},"finish_reason":"length"}],"usage":{"cost":0.0012}}').cost, 0.0012);
  assert.equal(readChunk('{"choices":[{"delta":{},"finish_reason":"length"}]}').finish, "length");
  assert.equal(readChunk('{"error":{"message":"overloaded"}}').error, "overloaded");
  assert.deepEqual(readChunk("[DONE]"), { done: true });
  assert.deepEqual(readChunk("not json"), {});
});

test("parseNdjson yields whole objects and the remainder", () => {
  const r = parseNdjson<{ t: number }>('{"t":1}\n\n{"t":2}\n{"t":');
  assert.deepEqual(r.items, [{ t: 1 }, { t: 2 }]);
  assert.equal(r.rest, '{"t":');
});
