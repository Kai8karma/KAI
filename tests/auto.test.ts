import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AutoSchema, buildSynthPrompt, MODELS, parseSynth, SEAT_API_MODELS } from "../lib/council";

const ids = ["a1", "b2", "c3"];

describe("auto mode", () => {
  it("maps every seat to a fixed model id", () => {
    for (const m of MODELS) assert.match(SEAT_API_MODELS[m.id], /^[a-z0-9-]+\/[a-z0-9.\-:]+$/);
  });

  it("rejects unknown seats from the client", () => {
    assert.equal(AutoSchema.safeParse({ session_id: "00000000-0000-4000-8000-000000000000", seats: ["claude", "gpt-9"] }).success, false);
    assert.equal(AutoSchema.safeParse({ session_id: "00000000-0000-4000-8000-000000000000", seats: ["claude", "gemini"] }).success, true);
  });

  it("numbers cards in the synth prompt", () => {
    const p = buildSynthPrompt("Q?", [{ model: "claude", answer: "x", confidence: 70 }, { model: "gemini", answer: "y", confidence: 40 }]);
    assert.ok(p.includes("Card 1 — claude"));
    assert.ok(p.includes("Card 2 — gemini"));
  });

  it("parses fenced JSON, maps card numbers to ids, drops unknown and duplicate cards", () => {
    const raw = '```json\n{"title":"T","summary":"S see https://ex.com/a","risks":"R","next_steps":"N","votes":[{"card":1,"vote":"Agree","reason":""},{"card":2,"vote":"Dissent","reason":"wrong date"},{"card":2,"vote":"Agree"},{"card":9,"vote":"Agree"}]}\n```';
    const r = parseSynth(raw, ids);
    assert.equal(r?.final.title, "T");
    assert.deepEqual(r?.final.sources, ["https://ex.com/a"]);
    assert.deepEqual(r?.votes, [
      { card_id: "a1", vote: "Agree", reason: "" },
      { card_id: "b2", vote: "Dissent", reason: "wrong date" },
    ]);
  });

  it("downgrades a Dissent without a reason to Partial", () => {
    const r = parseSynth('{"title":"T","summary":"S","votes":[{"card":3,"vote":"Dissent","reason":" "}]}', ids);
    assert.deepEqual(r?.votes, [{ card_id: "c3", vote: "Partial", reason: "" }]);
  });

  it("returns null for prose or missing fields", () => {
    assert.equal(parseSynth("I think card 1 is best.", ids), null);
    assert.equal(parseSynth('{"title":"T"}', ids), null);
  });
});
