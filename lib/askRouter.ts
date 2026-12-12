// Ask router: suggests which Council seats fit a question. Rule-based, $0, offline, isomorphic.
// A suggestion only — it never sends anything and the user can pick any seat.
import { MODELS } from "./council";
import { subForModel } from "./mesh";
import { redactForFreeTier } from "./redact";
import { rankByScore, type SeatScore } from "./calibration";
import { classifyLink } from "./router";
import type { Goal, Subscription } from "./types";

export type SeatId = (typeof MODELS)[number]["id"];

export interface AskRoute {
  kind: "build" | "video" | "fact_check" | "social" | "visual" | "general";
  seats: SeatId[]; // ordered, best first
  reason: string;
  privateData: boolean; // free seats dropped because the prompt holds data they shouldn't see
}

const has = (t: string, re: RegExp) => re.test(t);

/** Paid seats need a live Mesh row; free seats are always available. */
export function availableSeats(subs: Subscription[] | null): SeatId[] {
  return MODELS.filter((m) => m.freeTier || subs === null || Boolean(subForModel(m.model, subs))).map((m) => m.id);
}

export function routeAsk(input: { question: string; link?: string | null; goal: Goal; subs: Subscription[] | null; scores?: Record<string, SeatScore> | null }): AskRoute {
  const q = input.question.toLowerCase();
  const linkType = input.link ? classifyLink(input.link) : null;
  const privateData = redactForFreeTier(input.question).count > 0;

  let kind: AskRoute["kind"];
  let wanted: SeatId[];
  let reason: string;
  if (linkType === "youtube" || has(q, /\b(video|youtube|transcript|podcast)\b/)) {
    kind = "video";
    wanted = ["gemini", "claude", "chatgpt"];
    reason = "Video: Gemini handles video and long context. No captions? Paste the transcript.";
  } else if (has(q, /\b(is (this|it|that) true|fact[- ]?check|verify|supported|accurate|claim|source[sd]?)\b/)) {
    kind = "fact_check";
    wanted = ["deepseek", "claude", "grok"];
    reason = "Fact-check: an adversarial reader, a careful one, and Grok for recent posts on X.";
  } else if (input.goal === "Build" || has(q, /\b(code|build|spec|bug|api|refactor|deploy|schema|component|typescript|sql)\b/)) {
    kind = "build";
    wanted = ["claude", "chatgpt", "deepseek"];
    reason = "Build: reasoning and code first, plus one free seat to dissent.";
  } else if (input.goal === "Repurpose" || input.goal === "Publish" || has(q, /\b(post|hook|caption|reel|thread|linkedin|trend|viral|tweet|carousel)\b/)) {
    kind = "social";
    wanted = ["grok", "chatgpt", "claude"];
    reason = "Social: Grok for live signal, ChatGPT and Claude for drafts.";
  } else if (has(q, /\b(ui|ux|design|image|logo|infographic|mockup|screen|visual|layout)\b/)) {
    kind = "visual";
    wanted = ["gemini", "chatgpt", "vision"];
    reason = "Visual: multimodal seats first, plus a free vision model.";
  } else {
    kind = "general";
    wanted = ["claude", "gemini", "openrouter"];
    reason = "General: two strong seats and one free dissenter.";
  }

  // RSI: within the kind's seats, seats with a proven track record go first.
  wanted = rankByScore(wanted, (id) => MODELS.find((m) => m.id === id)?.model ?? id, input.scores);
  const pool = availableSeats(input.subs);
  const free = new Set<SeatId>(MODELS.filter((m) => m.freeTier).map((m) => m.id));
  let seats = wanted.filter((s) => pool.includes(s) && !(privateData && free.has(s)));
  // Always offer at least 2 seats: top up from what is available, paid first when data is private.
  for (const m of MODELS) {
    if (seats.length >= 2) break;
    if (!seats.includes(m.id) && pool.includes(m.id) && !(privateData && free.has(m.id))) seats.push(m.id);
  }
  if (privateData) reason += " Private data detected — free seats left out (they may train on prompts).";
  return { kind, seats, reason, privateData };
}

/** Keypad order: suggested seats first (in order), then the rest. */
export function orderSeats(suggested: SeatId[]): SeatId[] {
  return [...suggested, ...MODELS.map((m) => m.id).filter((id) => !suggested.includes(id))];
}
