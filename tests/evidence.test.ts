import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseTools, formatEvidence, formatSourceCheck, parseArxiv, parseCrossref, parseOpenAlex, parseWayback, parseWikipedia, searchQuery } from "../lib/evidence.ts";

test("searchQuery keeps strong terms", () => {
  assert.equal(searchQuery("Is the claim in this Vedic mathematics reel about zero supported?"), "claim mathematics reel supported vedic zero");
});

test("chooseTools: scholarly for claims/research, nothing scholarly for a social post", () => {
  assert.deepEqual(chooseTools({ kind: "fact_check", goal: "Build", question: "x" }), ["wikipedia", "openalex", "crossref", "arxiv"]);
  assert.deepEqual(chooseTools({ kind: "build", goal: "Build", question: "Add a dark mode toggle" }), ["wikipedia"]);
  assert.deepEqual(chooseTools({ kind: "social", goal: "Publish", question: "Write a hook" }), []);
  assert.deepEqual(chooseTools({ kind: "general", goal: "Build", question: "Publish SRTs for verified reels with scholar sources" }), ["wikipedia", "openalex", "crossref", "arxiv"]);
});

test("parses real API shapes", () => {
  assert.deepEqual(parseCrossref({ message: { items: [{ DOI: "10.31224/3744", title: ["Vedic Theorems based on Vedic Mathematics Sutras"], issued: { "date-parts": [[2024, 5, 28]] }, URL: "https://doi.org/10.31224/3744" }, { title: [] }] } }), [
    { tool: "crossref", title: "Vedic Theorems based on Vedic Mathematics Sutras", url: "https://doi.org/10.31224/3744", year: 2024 },
  ]);
  assert.equal(parseOpenAlex({ results: [{ id: "https://openalex.org/W1", doi: null, display_name: "A <i>study</i>", publication_year: 2020, cited_by_count: 5 }] })[0]?.title, "A study");
  const ax = parseArxiv(`<feed><title>q</title><entry><id>http://arxiv.org/abs/math/0611347v1</id><published>2006-11-12T11:38:42Z</published><title>Vedic Mathematics:
 'Vedic' or 'Mathematics'</title></entry></feed>`);
  assert.deepEqual(ax, [{ tool: "arxiv", title: "Vedic Mathematics: 'Vedic' or 'Mathematics'", url: "https://arxiv.org/abs/math/0611347v1", year: 2006 }]);
  const wp = parseWikipedia({ pages: [{ key: "Vedic_Mathematics", title: "Vedic Mathematics", excerpt: '<span class="searchmatch">Vedic</span> Mathematics is a book', description: null }] });
  assert.equal(wp[0]?.url, "https://en.wikipedia.org/wiki/Vedic_Mathematics");
  assert.equal(wp[0]?.note, "Vedic Mathematics is a book");
  assert.deepEqual(parseWayback({ archived_snapshots: { closest: { available: true, url: "http://web.archive.org/web/1/https://example.com/" } } }), { archived: true, url: "https://web.archive.org/web/1/https://example.com/" });
  assert.deepEqual(parseWayback({ archived_snapshots: {} }), { archived: false });
});

test("formatEvidence dedupes and caps; empty → null", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ tool: "wikipedia" as const, title: `T${i}`, url: `https://w/${i % 15}` }));
  const t = formatEvidence(items) ?? "";
  assert.equal((t.match(/^- /gm) ?? []).length, 12);
  assert.equal(formatEvidence([]), null);
  assert.ok(formatSourceCheck([{ url: "https://x", archived: false }])?.includes("weak"));
  assert.equal(formatSourceCheck([]), null);
});
