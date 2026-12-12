import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyLink, routeLink } from "../lib/router.ts";
import { routeImage, inferFlags } from "../lib/imageRouter.ts";
import { buildCustomPipeline, retrieveStatus, suggestAffiliate, TEMPLATES } from "../lib/pipeline.ts";

test("classify links", () => {
  assert.equal(classifyLink("https://youtu.be/abc"), "youtube");
  assert.equal(classifyLink("https://www.linkedin.com/posts/x"), "linkedin");
  assert.equal(classifyLink("https://x.com/a/status/1"), "x");
  assert.equal(classifyLink("https://www.instagram.com/reel/abc/"), "meta_public");
  assert.equal(classifyLink("https://www.instagram.com/me/reel/abc/", ["@me"]), "meta_own");
  assert.equal(classifyLink("https://site.com/a.pdf"), "file");
});

test("never scrape public meta; linkedin never via meta", () => {
  assert.match(routeLink("https://instagram.com/reel/1").reason, /we do not scrape/);
  assert.notEqual(routeLink("https://linkedin.com/posts/1").provider, "meta_graph");
});

test("youtube without captions blocks with readable reason", () => {
  const s = routeLink("https://youtu.be/x", true);
  assert.equal(s.status, "blocked");
  assert.equal(s.reason, "NotebookLM needs captions — paste transcript manually.");
  assert.equal(retrieveStatus([s]).status, "blocked");
  assert.equal(retrieveStatus([{ ...s, pasted: "transcript" }]).status, "done");
});

test("image router", () => {
  assert.equal(routeImage({ needInfographic: true }).provider, "chatgpt");
  // capability-based, not plan-name based
  const tx = { needTextHeavy: true };
  assert.match(routeImage(tx, { image_capability: "more_complex", thinking_images: true }).model, /Thinking/);
  assert.equal(routeImage(tx, { image_capability: "more", thinking_images: false }).provider, "chatgpt");
  assert.doesNotMatch(routeImage(tx, { image_capability: "more", thinking_images: false }).model, /Thinking/);
  assert.equal(routeImage(tx, { image_capability: "limited", thinking_images: false }).provider, "gemini");
  assert.equal(routeImage(tx, null).provider, "gemini");
  assert.equal(routeImage({ needSameSubject: true }).provider, "gemini");
  assert.equal(routeImage({ needQuickVariant: true }).provider, "meta_ai");
  const def = routeImage({});
  assert.equal(def.provider, "chatgpt");
  assert.ok(def.askUser);
  assert.ok(inferFlags("carousel with headline text").needTextHeavy);
});

test("pipeline A steps", () => {
  assert.deepEqual(TEMPLATES[0]?.def.steps.map((s) => s.id), ["intake", "retrieve", "transcribe", "council", "create", "publish"]);
});

test("custom builder: reel → carousel + linkedin + affiliate", () => {
  const r = buildCustomPipeline("Every time I paste a Reel, make a carousel + LinkedIn post + track affiliate.");
  assert.ok("def" in r);
  if ("def" in r) {
    assert.deepEqual(r.def.triggers, ["paste:reel"]);
    assert.deepEqual(r.def.outputs, ["carousel", "linkedin_post", "affiliate_tracking"]);
    assert.deepEqual(r.def.steps.map((s) => s.id), ["intake", "retrieve", "transcribe", "council", "create", "publish"]);
  }
  assert.ok("error" in buildCustomPipeline("do something nice please"));
});

test("affiliate suggestion", () => {
  assert.equal(suggestAffiliate("warm up a cold email inbox"), "InboxKit");
  assert.equal(suggestAffiliate("build a prospect list"), "Apollo");
});
