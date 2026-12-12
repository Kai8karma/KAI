// Council domain: pure + isomorphic (used by API routes, UI and tests).
import { z } from "zod";
import type { CouncilCard, FinalAnswer, SessionDetail } from "./types";

export const PROMPT_VERSION = "v1";
export const MIN_MODELS_FOR_VOTE = 2;

/** Manual-mode Council seats. freeTier ⇒ the copied prompt is redacted first. */
export const MODELS = [
  { id: "claude", label: "Claude", model: "claude", freeTier: false },
  { id: "gemini", label: "Gemini", model: "gemini", freeTier: false },
  { id: "chatgpt", label: "ChatGPT", model: "chatgpt", freeTier: false },
  { id: "deepseek", label: "DeepSeek", model: "deepseek", freeTier: true },
  { id: "grok", label: "Grok", model: "grok", freeTier: true },
  { id: "openrouter", label: "OpenRouter Free", model: "openrouter-free", freeTier: true },
  { id: "gemma", label: "Gemma", model: "gemma-free", freeTier: true },
  { id: "vision", label: "Nemotron VL", model: "nemotron-vl-free", freeTier: true },
] as const;

export type SeatKey = (typeof MODELS)[number]["id"];

/**
 * Auto mode: every seat is answered server-side through ONE OpenRouter key.
 * IDs verified against openrouter.ai/api/v1/models on 2026-12-12. Edit here only; clients send seat ids, never model ids.
 * Rough cost per seat call (2k in / 1k out): Sonnet, GPT Sol ≈ $0.014 · Gemini Hydrogen ≈ $0.01 · Grok ≈ $0.01 · DeepSeek Flash ≈ $0.001 · free seat $0.
 */
export const SEAT_API_MODELS: Record<SeatKey, string> = {
  claude: "anthropic/claude-sonnet-5.5",
  chatgpt: "openai/gpt-6.2-sol",
  gemini: "google/gemini-4-hydrogen",
  deepseek: "deepseek/deepseek-v4.1-flash",
  grok: "x-ai/grok-4.7",
  openrouter: "nvidia/nemotron-3-ultra-550b-a55b:free",
  gemma: "google/gemma-4-31b-it:free",
  vision: "nvidia/nemotron-3.5-super-vl:free",
};
export const SYNTH_MODEL = "anthropic/claude-sonnet-5.5";

/** Max tier: flagship models (the ones behind the top consumer plans), ~10× the cost of a standard council. */
export const SEAT_API_MODELS_MAX: Record<SeatKey, string> = {
  claude: "anthropic/claude-opus-5.5",
  chatgpt: "openai/gpt-6.3-astra",
  gemini: "google/gemini-4-argon",
  deepseek: "deepseek/deepseek-v4-pro-0813",
  grok: "x-ai/grok-4.7",
  openrouter: "nvidia/nemotron-3-ultra-550b-a55b:free",
  gemma: "google/gemma-4-31b-it:free",
  vision: "nvidia/nemotron-3.5-super-vl:free",
};
export const SYNTH_MODEL_MAX = "anthropic/claude-opus-5.5";
export const TIERS = ["standard", "max"] as const;
export const seatModel = (seat: SeatKey, tier: "standard" | "max" = "standard") => (tier === "max" ? SEAT_API_MODELS_MAX : SEAT_API_MODELS)[seat];
/** Hard cap on output tokens per call: bounds the cost of a council. */
export const AUTO_MAX_TOKENS = 1200;
/** Seats whose model always reasons before answering need room for it (DeepSeek Flash: 4k out ≈ $0.002). */
export const SEAT_MAX_TOKENS: Partial<Record<SeatKey, number>> = { deepseek: 4000 };

/** Prompt for the synthesizer: draft a final answer and a stance on each card. The human still finalizes. */
export function buildSynthPrompt(question: string, cards: Array<{ model: string; answer: string; confidence: number }>): string {
  return [
    "You chair a Council of AI models. Read every member's answer to the question, then reply with ONLY one JSON object, no prose, no code fence:",
    '{"title": string (max 120 chars), "summary": string (the best combined answer), "risks": string (disagreements, weak facts), "next_steps": string, "votes": [{"card": number, "vote": "Agree" | "Partial" | "Dissent", "reason": string}]}',
    "Give exactly one vote per card. Agree = the card matches the summary. Partial = useful but incomplete or partly wrong. Dissent = it contradicts the summary; reason is required. Keep minority views in risks; do not hide them.",
    `## Question\n${question.trim()}`,
    ...cards.map((c, i) => `## Card ${i + 1} — ${c.model} (confidence ${c.confidence})\n${c.answer.trim()}`),
  ].join("\n\n");
}

const SynthSchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  risks: z.string().default(""),
  next_steps: z.string().default(""),
  votes: z.array(z.object({ card: z.coerce.number().int(), vote: z.enum(["Agree", "Partial", "Dissent"]), reason: z.string().default("") })).default([]),
});

/** Parse the synthesizer's JSON. Unknown cards are dropped; a Dissent without a reason becomes Partial. Null when unusable. */
export function parseSynth(raw: string, cardIds: string[]): { final: FinalAnswer; votes: Array<{ card_id: string; vote: "Agree" | "Partial" | "Dissent"; reason: string }> } | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const r = SynthSchema.safeParse(json);
  if (!r.success) return null;
  const seen = new Set<string>();
  const votes = r.data.votes.flatMap((v) => {
    const id = cardIds[v.card - 1];
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const reason = v.reason.trim().slice(0, 1000);
    return [{ card_id: id, vote: v.vote === "Dissent" && !reason ? ("Partial" as const) : v.vote, reason: v.vote === "Dissent" ? reason : "" }];
  });
  return {
    final: { title: r.data.title.slice(0, 200), summary: r.data.summary.slice(0, 20000), risks: r.data.risks.trim().slice(0, 5000), next_steps: r.data.next_steps.trim().slice(0, 5000), sources: extractUrls(r.data.summary + "\n" + r.data.risks).slice(0, 30) },
    votes,
  };
}

/**
 * API-mode allowlist (OpenRouter free models, from the master prompt, Dec 2026).
 * Free models may train on prompts → server always redacts before sending.
 * Verify on openrouter.ai/models; edit this list, never accept arbitrary IDs from the client.
 */
export const API_MODELS = [
  "openrouter/free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
  "meta/muse-ember-1.1:free",
] as const;

/** Allowed: in the allowlist, no "~latest", and the only permitted suffix is ":free". */
export function isAllowedModelId(id: string): boolean {
  if (!(API_MODELS as readonly string[]).includes(id)) return false;
  if (id.includes("~") || /latest/i.test(id)) return false;
  const suffix = id.split(":")[1];
  return suffix === undefined || suffix === "free";
}

export const GOALS = ["Repurpose", "Research", "Build", "Publish"] as const;

export function sessionCode(date: Date, seq: number): string {
  return `COUNCIL-${date.toISOString().slice(0, 10)}-${String(seq).padStart(3, "0")}`;
}

export function buildCouncilPrompt(input: { question: string; link: string | null; goal: string; masterContext: string | null; repo?: string | null; repoContext?: string | null; memory?: string | null }): string {
  return [
    input.masterContext ? `## Context\n${input.masterContext.trim()}` : null,
    input.memory ?? null,
    input.repoContext ?? (input.repo ? `## Repository\nhttps://github.com/${input.repo}` : null),
    `## Goal\n${input.goal}`,
    `## Question\n${input.question.trim()}`,
    input.link ? `## Source link\n${input.link}` : null,
    "## Answer format (required)",
    "ANSWER: <your answer>",
    "CONFIDENCE: <0-100>",
    "SOURCES: <one URL per line, or 'none'>",
    "You are one member of a Council. Other models answer the same question. Flag any fact you are unsure of.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function extractUrls(text: string): string[] {
  const urls = text.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [];
  return [...new Set(urls.map((u) => u.replace(/[.,;]+$/, "")))].slice(0, 20);
}

/** Best-effort parse of ANSWER / CONFIDENCE / SOURCES. Falls back to the raw text. */
export function parseModelOutput(raw: string): { answer: string; confidence: number; sources: string[] } {
  const ans = raw.match(/ANSWER:\s*([\s\S]*?)(?=\n\s*(?:CONFIDENCE|SOURCES):|$)/i)?.[1]?.trim();
  const confMatch = raw.match(/CONFIDENCE:\s*(\d{1,3}|high|med(?:ium)?|low)/i)?.[1]?.toLowerCase();
  let confidence = 50;
  if (confMatch) {
    const n = Number(confMatch);
    confidence = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : confMatch === "high" ? 80 : confMatch === "low" ? 25 : 50;
  }
  const srcBlock = raw.match(/SOURCES:\s*([\s\S]*)$/i)?.[1] ?? raw;
  return { answer: ans || raw.trim(), confidence, sources: extractUrls(srcBlock) };
}

/** Dissent log is built from Dissent votes — never optional, never hidden. */
export function buildDissentLog(cards: CouncilCard[], extra?: string): string {
  const lines = cards.filter((c) => c.vote === "Dissent").map((c) => `- ${c.model}: ${c.dissent_reason}`);
  const note = extra?.trim();
  if (note) lines.push(...note.split(/\r?\n/).filter(Boolean).map((l) => (l.startsWith("-") ? l : `- ${l}`)));
  return lines.length ? lines.join("\n") : "- No dissent recorded.";
}

function firstParagraph(t: string): string {
  return (t.trim().split(/\n\s*\n/)[0] ?? "").slice(0, 1200);
}

/**
 * Auto-suggest a Final Answer from majority Agree. The human can override every field.
 * Majority = more than half of the voted cards are Agree.
 */
export function suggestFinal(question: string, cards: CouncilCard[]): { final: FinalAnswer | null; reason: string } {
  const voted = cards.filter((c) => c.vote);
  const agree = voted.filter((c) => c.vote === "Agree");
  if (voted.length === 0) return { final: null, reason: "Vote on the cards first." };
  if (agree.length * 2 <= voted.length) return { final: null, reason: "No majority Agree — write the final answer yourself or ask a follow-up." };
  const best = [...agree].sort((a, b) => b.confidence - a.confidence)[0];
  if (!best) return { final: null, reason: "No Agree card." };
  const partial = voted.filter((c) => c.vote === "Partial");
  const dissent = voted.filter((c) => c.vote === "Dissent");
  return {
    reason: `${agree.length}/${voted.length} Agree — suggested from ${best.model} (confidence ${best.confidence}).`,
    final: {
      title: question.trim().split("\n")[0]?.slice(0, 120) ?? "Council answer",
      summary: firstParagraph(best.answer),
      risks: [...dissent.map((c) => `${c.model} dissents: ${c.dissent_reason}`), ...partial.map((c) => `${c.model} only partially agrees.`)].join("\n") || "None raised.",
      next_steps: "",
      sources: [...new Set(agree.flatMap((c) => c.sources))],
    },
  };
}

export function toMarkdown(d: SessionDetail): string {
  const s = d.session;
  const parts = [
    `# ${s.code} — ${s.final_answer?.title ?? s.question.slice(0, 80)}`,
    `Goal: ${s.goal} · Status: ${s.status} · Prompt ${s.prompt_version} · Created ${s.created_at}${s.finalized_at ? ` · Finalized ${s.finalized_at}` : ""}`,
    `## Question\n${s.question}${s.link ? `\n\nLink: ${s.link}` : ""}`,
    "## Council",
    ...d.cards.map(
      (c) =>
        `### ${c.model} (${c.mode}, prompt ${c.prompt_version}, ${c.created_at})\nVote: ${c.vote ?? "none"}${c.vote === "Dissent" ? ` — ${c.dissent_reason}` : ""} · Confidence ${c.confidence}\n${c.sources.length ? `Sources: ${c.sources.join(", ")}\n` : ""}\n${c.answer}`,
    ),
  ];
  if (s.final_answer) {
    const f = s.final_answer;
    parts.push(
      `## Final answer: ${f.title}`,
      f.summary,
      `### Risks\n${f.risks || "—"}`,
      `### Next steps\n${f.next_steps || "—"}`,
      `### Sources\n${f.sources.length ? f.sources.map((u) => `- ${u}`).join("\n") : "—"}`,
    );
  }
  parts.push(`## Dissent log\n${s.dissent_log || buildDissentLog(d.cards)}`);
  return parts.join("\n\n");
}

// ---------- API schemas ----------

const url = z.string().trim().url().max(2000);
const text = (max: number) => z.string().trim().min(1).max(max);

export const FinalAnswerSchema = z.object({
  title: text(200),
  summary: text(20000),
  risks: z.string().trim().max(5000).default(""),
  next_steps: z.string().trim().max(5000).default(""),
  sources: z.array(url).max(30).default([]),
});

export const CreateSessionSchema = z.object({
  question: text(20000),
  link: url.nullable().optional(),
  goal: z.enum(GOALS).default("Research"),
  master_context_id: z.string().uuid().nullable().optional(),
  repo: z.string().trim().max(200).nullable().optional(),
  tier: z.enum(TIERS).default("standard"),
});

export const OutcomeSchema = z.object({ session_id: z.string().uuid(), outcome: z.enum(["worked", "failed"]).nullable() });
export const DispatchSchema = z.object({ session_id: z.string().uuid() });

export const AddCardSchema = z.object({
  session_id: z.string().uuid(),
  model: text(100),
  answer: text(50000),
  confidence: z.number().int().min(0).max(100).optional(),
  sources: z.array(url).max(20).optional(),
});

export const UpdateCardSchema = z.object({
  card_id: z.string().uuid(),
  answer: text(50000).optional(),
  confidence: z.number().int().min(0).max(100).optional(),
  sources: z.array(url).max(20).optional(),
});

export const VoteSchema = z
  .object({
    card_id: z.string().uuid(),
    vote: z.enum(["Agree", "Partial", "Dissent"]),
    dissent_reason: z.string().trim().max(1000).optional().default(""),
  })
  .refine((v) => v.vote !== "Dissent" || v.dissent_reason.length > 0, { message: "Dissent requires a reason", path: ["dissent_reason"] });

export const FinalizeSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("final"), session_id: z.string().uuid(), final: FinalAnswerSchema, dissent_notes: z.string().max(5000).optional() }),
  z.object({ outcome: z.literal("no_consensus"), session_id: z.string().uuid(), dissent_notes: z.string().max(5000).optional() }),
]);

export const SessionActionSchema = z.object({
  session_id: z.string().uuid(),
  action: z.enum(["save_vault", "save_brief", "publish_queue"]),
});

export const AutoSchema = z.object({
  session_id: z.string().uuid(),
  seats: z.array(z.enum(MODELS.map((m) => m.id) as [SeatKey, ...SeatKey[]])).min(1).max(MODELS.length),
});

export const FanoutSchema = z.object({
  session_id: z.string().uuid(),
  models: z.array(z.string()).min(1).max(5),
  redaction_previewed: z.literal(true, { errorMap: () => ({ message: "Show the redaction preview before sending" }) }),
});
