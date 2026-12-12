import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalUrl, classifyTopics, councilQuestion, dedupe, parseArxivFeed, parseDigest, parseHfModels, parseHfPapers, parseHn, parseRss, rank } from "../lib/news.ts";

test("parseRss reads RSS items with CDATA and Atom entries", () => {
  const rss = `<rss><channel><title>X</title><item><title><![CDATA[Easing power grid congestion]]></title><link>https://deepmind.google/blog/canos/</link><description>&lt;p&gt;CANOS &amp; grids&lt;/p&gt;</description><pubDate>Fri, 11 Dec 2026 14:59:34 +0000</pubDate></item></channel></rss>`;
  const r = parseRss(rss, "deepmind");
  assert.equal(r.length, 1);
  assert.equal(r[0]?.title, "Easing power grid congestion");
  assert.equal(r[0]?.summary, "CANOS & grids");
  assert.equal(r[0]?.published_at, "2026-12-11T14:59:34.000Z");
  const atom = `<feed><entry><title>Qubit news</title><link href="https://q.example/a"/><updated>2026-12-10T00:00:00Z</updated><summary>Error correction</summary></entry></feed>`;
  assert.equal(parseRss(atom, "q")[0]?.url, "https://q.example/a");
});

test("parseArxivFeed drops version suffix and keeps categories", () => {
  const r = parseArxivFeed(`<feed><entry><id>http://arxiv.org/abs/2612.17347v1</id><published>2026-12-10T18:59:59Z</published><title>MI-MMSearch: Benchmark</title><summary>We test agents.</summary><category term="cs.AI"/><category term="cs.CL"/></entry></feed>`);
  assert.equal(r[0]?.url, "https://arxiv.org/abs/2612.17347");
  assert.ok(r[0]?.summary.includes("[cs.AI cs.CL]"));
});

test("HF papers keep code links; HF models become open-weights items; HN keeps points", () => {
  const p = parseHfPapers([{ paper: { id: "2612.09231", title: "OmniDiMM", summary: "Any-to-any", upvotes: 12, publishedAt: "2026-12-05T00:00:00.000Z", githubRepo: "https://github.com/EPFL-VILAB/omnidimm", githubStars: 400 } }]);
  assert.deepEqual([p[0]?.url, p[0]?.code_url, p[0]?.score], ["https://huggingface.co/papers/2612.09231", "https://github.com/EPFL-VILAB/omnidimm", 32]);
  const m = parseHfModels([{ id: "Qwen/Qwen4-35B-A3B", pipeline_tag: "image-text-to-text", tags: ["license:apache-2.0"], downloads: 244580, likes: 8714, trendingScore: 2706 }]);
  assert.ok(m[0]?.summary.includes("license apache-2.0"));
  assert.equal(m[0]?.kind, "model");
  const h = parseHn({ hits: [{ objectID: "1", title: "GPU news", url: null, points: 150 }] });
  assert.equal(h[0]?.url, "https://news.ycombinator.com/item?id=1");
});

test("classifyTopics tags quantum, chips, models, research", () => {
  assert.deepEqual(classifyTopics({ title: "New logical qubits with error correction", summary: "", kind: "news" }), ["quantum"]);
  assert.ok(classifyTopics({ title: "NVIDIA Rubin GPU ships", summary: "", kind: "news" }).includes("chips"));
  assert.deepEqual(classifyTopics({ title: "Qwen/Qwen4-35B-A3B", summary: "Open weights", kind: "model" }).sort(), ["models"]);
  assert.ok(classifyTopics({ title: "A benchmark", summary: "agents [cs.AI]", kind: "paper" }).includes("research"));
  assert.ok(classifyTopics({ title: "Introducing GPT-6.3 Astra", summary: "", kind: "news" }).includes("models"));
  assert.ok(!classifyTopics({ title: "Planopolis: 3D urban world", summary: "existing models struggle with geometry", kind: "paper" }).includes("models"));
});

test("dedupe ignores tracking params; rank prefers fresh, upvoted, with code", () => {
  assert.equal(canonicalUrl("https://a.com/x/?utm_source=rss&id=2#top"), "https://a.com/x/?id=2");
  assert.equal(dedupe([{ url: "https://a.com/x?utm_medium=a" }, { url: "https://a.com/x" }]).length, 1);
  const now = Date.parse("2026-12-12T12:00:00Z");
  const r = rank(
    [
      { id: "old", published_at: "2026-12-01T00:00:00Z", score: 0, code_url: null },
      { id: "fresh", published_at: "2026-12-12T10:00:00Z", score: 0, code_url: null },
      { id: "hot", published_at: "2026-12-11T12:00:00Z", score: 300, code_url: "https://github.com/x" },
    ],
    now,
  );
  assert.deepEqual(r.map((x) => x.id), ["hot", "fresh", "old"]);
});

test("parseDigest validates the JSON; councilQuestion names the repo", () => {
  assert.equal(parseDigest('```json\n{"what":"A model","production":"ready","why":"weights out","how_to_use":"pip install","try_it":"x=1"}\n```')?.production, "ready");
  assert.equal(parseDigest('{"what":"x","production":"maybe"}'), null);
  assert.equal(parseDigest("no json"), null);
  assert.ok(councilQuestion({ title: "T", url: "https://u", kind: "paper", code_url: null }, "Kai8karma/KAI").includes("in Kai8karma/KAI"));
});
