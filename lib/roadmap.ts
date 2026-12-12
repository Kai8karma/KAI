// Roadmap pipeline: ROADMAP.md → items → one Council per item → agent draft PR (code) or a plan (human) → merged → next.
// Pure + isomorphic. Two human gates per item: you finalize the plan, you merge the PR.
import { z } from "zod";
import type { CouncilSession, RoadmapItem } from "./types";

export interface ParsedItem {
  phase: string;
  title: string;
  detail: string;
  done: boolean;
}

const strip = (s: string) => s.replace(/\*\*|__|`/g, "").trim();

/**
 * Reads bullets ("- text", "- **Label:** text", "- [ ] task", "- [x] done") under headings.
 * A bold label becomes the title; the heading (or the label's "Phase N" prefix) becomes the phase.
 */
export function parseRoadmap(md: string): ParsedItem[] {
  const items: ParsedItem[] = [];
  let heading = "Roadmap";
  for (const raw of md.split(/\r?\n/)) {
    const h = raw.match(/^#{1,4}\s+(.+)/);
    if (h?.[1]) {
      heading = strip(h[1]);
      continue;
    }
    const b = raw.match(/^\s{0,3}[-*]\s+(?:\[( |x|X)\]\s+)?(.+)$/);
    if (!b?.[2]) continue;
    const done = (b[1] ?? "").toLowerCase() === "x";
    const body = b[2].trim();
    const labelled = body.match(/^\*\*(.+?)\*\*\s*:?\s*(.*)$/);
    let title = strip(labelled ? labelled[1] ?? "" : body).replace(/:$/, "");
    const detail = strip(labelled ? labelled[2] ?? "" : "");
    const ph = title.match(/^(Phase\s+\d+)\s*[—–:-]\s*(.+)$/i);
    const phase = ph?.[1] ?? heading;
    if (ph?.[2]) title = ph[2].trim();
    if (!title) continue;
    items.push({ phase, title: title.slice(0, 200), detail: detail.slice(0, 2000), done });
  }
  return items;
}

const HUMAN = /\b(sponsor|sponsors|bount(y|ies)|fund(ing|s|ed)?|crowdfund\w*|pay(ment|out)?s?|donat\w*|hire|hiring|recruit\w*|ledger|invoice|contract|partner(ship)?s?|legal)\b|₹|\$\d/i;

/** "human" items (money, people, legal) get a plan only — never an agent PR. Everything else is "code". */
export function classifyItem(text: string): "code" | "human" {
  return HUMAN.test(text) ? "human" : "code";
}

export function itemQuestion(repo: string, it: Pick<RoadmapItem, "phase" | "title" | "detail" | "kind">): string {
  return [
    `Roadmap item for ${repo} — ${it.phase}: ${it.title}.`,
    it.detail ? `Roadmap text: ${it.detail}` : null,
    it.kind === "code"
      ? "What is the smallest shippable next deliverable for this item, as a concrete change to the repo (files to add or edit, checks to run)? It will be implemented by a coding agent as a draft PR."
      : "This item involves money, people or partners, so no code agent will act on it. Give a concrete step-by-step plan a human can execute this week, with risks.",
  ]
    .filter(Boolean)
    .join("\n");
}

export const ROADMAP_STATUSES = ["todo", "council", "building", "review", "done"] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];

/**
 * Status from what actually happened: session state, agent dispatch, PR state.
 * Human items stop at "review" (plan ready) until you mark them done.
 */
export function deriveStatus(it: Pick<RoadmapItem, "status" | "kind">, session: CouncilSession | null, pr: { state: "open" | "merged" | "closed" } | null): RoadmapStatus {
  if (it.status === "done") return "done";
  if (!session) return "todo";
  if (session.status === "open") return "council";
  if (session.status === "no_consensus") return "council";
  if (it.kind === "human") return "review";
  if (pr?.state === "merged") return "done";
  if (pr?.state === "open") return "review";
  if (session.agent_run) return "building";
  return "council";
}

/** Next item to start: first todo in file order. */
export function nextItem<T extends Pick<RoadmapItem, "status" | "position">>(items: T[]): T | null {
  return [...items].filter((i) => i.status === "todo").sort((a, b) => a.position - b.position)[0] ?? null;
}

export const ImportRoadmapSchema = z.object({ repo: z.string().trim().min(3).max(200), path: z.string().trim().max(200).default("ROADMAP.md") });
export const StartItemSchema = z.object({ item_id: z.string().uuid(), tier: z.enum(["standard", "max"]).default("standard") });
export const MarkItemSchema = z.object({ item_id: z.string().uuid(), status: z.enum(["todo", "done"]) });
