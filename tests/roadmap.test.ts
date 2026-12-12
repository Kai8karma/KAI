import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyItem, deriveStatus, itemQuestion, nextItem, parseRoadmap } from "../lib/roadmap.ts";
import type { CouncilSession } from "../lib/types.ts";

const SANATAN = `# Roadmap — Transparent Crowdfunding Milestones
- **Phase 0 — Scaffold (Now):** 100-reel catalog, 3 exemplar reels fully verified, explorer live on GitHub Pages.
- **Phase 1 — First 10 Reels:** All [MATH] reels scholar-verified, scripts in EN / Hinglish / Hindi, SRTs published.
- **Phase 2 — Scholar Bounties:** GitHub Sponsors funds ₹2,000 / reel for primary-source review. Public ledger in README.
- **Phase 3 — AI Lab Dataset:** Release \`catalog.json\` + proof outputs as CC BY-SA dataset for DevRel / research.
- **Phase 4 — 100 Reels:** Full catalog scholar-verified or explicitly marked [MYTH]/[LAB-ONLY]. No AI-DRAFT left.`;

test("parses sanatan's ROADMAP.md into 5 phase items", () => {
  const items = parseRoadmap(SANATAN);
  assert.equal(items.length, 5);
  assert.deepEqual(items[1], { phase: "Phase 1", title: "First 10 Reels", detail: "All [MATH] reels scholar-verified, scripts in EN / Hinglish / Hindi, SRTs published.", done: false });
  assert.equal(items[3]?.detail.includes("catalog.json"), true);
});

test("parses checkbox tasks under headings", () => {
  const items = parseRoadmap("## v2\n- [x] Ship auth\n- [ ] Add **search**\nnot a bullet\n");
  assert.deepEqual(items.map((i) => [i.phase, i.title, i.done]), [["v2", "Ship auth", true], ["v2", "Add search", false]]);
});

test("money and people items are human-only", () => {
  assert.equal(classifyItem("Scholar Bounties GitHub Sponsors funds ₹2,000 / reel"), "human");
  assert.equal(classifyItem("First 10 Reels SRTs published"), "code");
  assert.equal(classifyItem("AI Lab Dataset release catalog.json"), "code");
});

test("question asks for a PR-sized change on code items, a plan on human items", () => {
  assert.ok(itemQuestion("a/b", { phase: "Phase 1", title: "T", detail: "", kind: "code" }).includes("draft PR"));
  assert.ok(itemQuestion("a/b", { phase: "Phase 2", title: "T", detail: "", kind: "human" }).includes("no code agent"));
});

const s = (over: Partial<CouncilSession>) => ({ id: "s", status: "open", agent_run: null, ...over }) as CouncilSession;

test("status follows session, agent and PR", () => {
  const code = { status: "council" as const, kind: "code" as const };
  assert.equal(deriveStatus(code, null, null), "todo");
  assert.equal(deriveStatus(code, s({}), null), "council");
  assert.equal(deriveStatus(code, s({ status: "finalized" }), null), "council");
  assert.equal(deriveStatus(code, s({ status: "finalized", agent_run: { status: "dispatched", at: "", url: "" } }), null), "building");
  assert.equal(deriveStatus(code, s({ status: "finalized" }), { state: "open" }), "review");
  assert.equal(deriveStatus(code, s({ status: "finalized" }), { state: "merged" }), "done");
  assert.equal(deriveStatus({ status: "council", kind: "human" }, s({ status: "finalized" }), null), "review");
  assert.equal(deriveStatus({ status: "done", kind: "human" }, null, null), "done");
});

test("nextItem is the first todo in file order", () => {
  assert.equal(nextItem([{ status: "done", position: 0 }, { status: "todo", position: 2 }, { status: "todo", position: 1 }])?.position, 1);
  assert.equal(nextItem([{ status: "done", position: 0 }]), null);
});
