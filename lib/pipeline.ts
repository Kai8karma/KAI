// Pipelines: templates A/B/C, Custom Builder, run helpers. Pure + isomorphic.
// Nothing here auto-publishes, auto-pays or auto-sends: every stage ends in a human action.
import { z } from "zod";
import { routeImage, inferFlags } from "./imageRouter";
import type { PipelineDef, PipelineStep, PipelineType, QueueItem, RunSource, RunStage, StageId } from "./types";

const S = (id: StageId, label: string, provider: string): PipelineStep => ({ id, label, provider });

export const TEMPLATES: Array<{ type: Exclude<PipelineType, "custom">; def: PipelineDef }> = [
  {
    type: "repurpose",
    def: {
      id: "repurpose",
      name: "A · Social Repurpose",
      input: "1 Reel / YouTube / LinkedIn link",
      min_links: 1,
      max_links: 1,
      triggers: ["paste:link"],
      outputs: ["carousel", "linkedin_post", "x_thread", "reel_script", "thumbnail"],
      steps: [
        S("intake", "Intake", "you"),
        S("retrieve", "Retrieve", "router"),
        S("transcribe", "Extract", "notebooklm / meta_ai / claude"),
        S("council", "Council picks 1 hook", "council"),
        S("create", "Create (ChatGPT carousel, Gemini hero, Meta AI captions)", "image router"),
        S("publish", "Human approves → Publish Queue", "you"),
      ],
    },
  },
  {
    type: "research",
    def: {
      id: "research",
      name: "B · Research",
      input: "3–5 YouTube + 2 Reels",
      min_links: 1,
      max_links: 7,
      triggers: ["paste:links"],
      outputs: ["research_brief", "study_guide", "faq"],
      steps: [
        S("intake", "Intake", "you"),
        S("retrieve", "Retrieve", "router"),
        S("transcribe", "NotebookLM ingests transcripts", "notebooklm"),
        S("council", "Cross-video Council + dissent", "council"),
        S("create", "Claude writes Research Brief with citations", "claude"),
      ],
    },
  },
  {
    type: "build",
    def: {
      id: "build",
      name: "C · Build",
      input: "Idea in 5 lines",
      min_links: 0,
      max_links: 0,
      triggers: ["idea"],
      outputs: ["deployed_url", "hero_image", "infographic", "captions", "affiliate_tracking"],
      steps: [
        S("intake", "Idea (5 lines)", "you"),
        S("council", "Council refines spec", "council"),
        S("build", "Claude Agent Teams build (human reviews)", "claude_code"),
        S("publish", "Deploy approved → launch kit to Queue", "you"),
      ],
    },
  },
];

// ---------- Custom Builder (plain language → pipeline JSON) ----------

const OUTPUT_WORDS: Array<{ re: RegExp; out: string }> = [
  { re: /carousel/i, out: "carousel" },
  { re: /linked\s?in (post|article)/i, out: "linkedin_post" },
  { re: /\b(x|twitter) (thread|post)|tweet/i, out: "x_thread" },
  { re: /reel script|script/i, out: "reel_script" },
  { re: /thumbnail/i, out: "thumbnail" },
  { re: /infographic/i, out: "infographic" },
  { re: /hero image|image/i, out: "hero_image" },
  { re: /caption/i, out: "captions" },
  { re: /research brief|brief/i, out: "research_brief" },
  { re: /study guide/i, out: "study_guide" },
  { re: /\bfaq\b/i, out: "faq" },
  { re: /affiliate/i, out: "affiliate_tracking" },
  { re: /\b(deploy|ship|build) (an? )?(app|site|tool)/i, out: "deployed_url" },
];

const TRIGGER_WORDS: Array<{ re: RegExp; t: string }> = [
  { re: /\breels?\b/i, t: "paste:reel" },
  { re: /youtube|video/i, t: "paste:youtube" },
  { re: /linked\s?in/i, t: "paste:linkedin" },
  { re: /\b(article|blog|url|links?)\b/i, t: "paste:link" },
  { re: /\bidea\b/i, t: "idea" },
];

const SOCIAL = new Set(["carousel", "linkedin_post", "x_thread", "reel_script", "thumbnail", "infographic", "hero_image", "captions"]);

export function buildCustomPipeline(text: string): { def: PipelineDef } | { error: string } {
  const t = text.trim();
  if (t.length < 10) return { error: "Describe it in a sentence, e.g. “Every time I paste a Reel, make a carousel + LinkedIn post + track affiliate.”" };
  const outputs = [...new Set(OUTPUT_WORDS.filter((w) => w.re.test(t)).map((w) => w.out))];
  if (!outputs.length) return { error: "No outputs found. Mention what to make: carousel, LinkedIn post, X thread, thumbnail, research brief…" };
  // Triggers come from the "every time I …" clause only, so "LinkedIn post" (an output) isn't a trigger.
  const clause = t.match(/^(.*?)(?:,|\b(?:make|create|generate|produce|then|write)\b)/i)?.[1] ?? t;
  const triggers = [...new Set(TRIGGER_WORDS.filter((w) => w.re.test(clause)).map((w) => w.t))];
  if (!triggers.length) triggers.push("paste:link");
  const takesLinks = triggers.some((x) => x.startsWith("paste:"));
  const steps: PipelineStep[] = [S("intake", "Intake", "you")];
  if (takesLinks) steps.push(S("retrieve", "Retrieve", "router"), S("transcribe", "Extract", "notebooklm / meta_ai / claude"));
  steps.push(S("council", "Council votes + dissent", "council"));
  if (outputs.includes("deployed_url")) steps.push(S("build", "Claude Code builds (human reviews)", "claude_code"));
  if (outputs.some((o) => SOCIAL.has(o) || o.endsWith("brief") || o === "faq" || o === "study_guide")) {
    const img = routeImage(inferFlags(t));
    steps.push(S("create", `Create assets (images → ${img.model})`, "image router"));
  }
  steps.push(S("publish", "Human approves → Publish Queue", "you"));
  const slug = outputs.slice(0, 3).join("-").replace(/_/g, "-");
  return {
    def: {
      id: `custom-${slug}`.slice(0, 60),
      name: t.length > 60 ? `${t.slice(0, 57)}…` : t,
      input: takesLinks ? "1 link" : "Idea",
      min_links: takesLinks ? 1 : 0,
      max_links: takesLinks ? 1 : 0,
      triggers,
      outputs,
      steps,
    },
  };
}

// ---------- Run helpers ----------

export function initialStages(def: PipelineDef, sources: RunSource[]): RunStage[] {
  return def.steps.map((s) => {
    if (s.id === "intake") return { ...s, status: "done", reason: "", notes: "" };
    if (s.id === "retrieve") {
      const blocked = sources.find((x) => x.status === "blocked");
      return { ...s, status: blocked ? "blocked" : "waiting", reason: blocked ? blocked.reason : "Paste text for each source.", notes: "" };
    }
    return { ...s, status: "waiting", reason: "", notes: "" };
  });
}

export function retrieveStatus(sources: RunSource[]): { status: RunStage["status"]; reason: string } {
  const blocked = sources.find((s) => s.status === "blocked" && !s.pasted.trim());
  if (blocked) return { status: "blocked", reason: blocked.reason };
  const missing = sources.filter((s) => !s.pasted.trim()).length;
  return missing ? { status: "waiting", reason: `${missing} source(s) still need text.` } : { status: "done", reason: "" };
}

export function runStatus(stages: RunStage[]): "running" | "blocked" | "done" {
  if (stages.some((s) => s.status === "blocked")) return "blocked";
  return stages.every((s) => s.status === "done") ? "done" : "running";
}

/** Canonical Brief (Claude normalises it in practice; v0.1 assembles what the human pasted). */
export function canonicalBrief(title: string, sources: RunSource[], notes: string): string {
  return [
    `# ${title}`,
    notes.trim() ? `## Extract notes\n${notes.trim()}` : null,
    "## Sources",
    ...sources.map((s, i) => `### [${i + 1}] ${s.type} — ${s.url}\n${s.pasted.trim() || "(no text)"}`),
    "## Council questions",
    "1. Is each claim supported by the transcript/source?",
    "2. Which hook is strongest?",
    "3. Is the image brief clear?",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const AFFILIATE_RULES: ReadonlyArray<{ program: string; re: RegExp }> = [
  { program: "InboxKit", re: /\b(cold email|email infra|inbox|deliverab|warm[- ]?up|mailbox|domains?)\b/i },
  { program: "Apollo", re: /\b(prospect|lead list|apollo|sales intel|contact data|outbound)\b/i },
];

/** Suggest (never auto-insert) an affiliate program for a post. */
export function suggestAffiliate(text: string): string | null {
  return AFFILIATE_RULES.find((r) => r.re.test(text))?.program ?? null;
}

export const QUEUE_FLOW = ["Draft", "Approved", "Scheduled", "Published"] as const;

export function nextQueueStatus(s: QueueItem["status"]): QueueItem["status"] | null {
  const i = QUEUE_FLOW.indexOf(s);
  return i >= 0 && i < QUEUE_FLOW.length - 1 ? (QUEUE_FLOW[i + 1] ?? null) : null;
}

// ---------- API schemas ----------

export const CreateRunSchema = z.object({
  pipeline_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  links: z.array(z.string().trim().url().max(2000)).max(7).default([]),
  idea: z.string().trim().max(2000).optional().default(""),
  no_captions: z.array(z.string()).optional().default([]),
});

export const CustomPipelineSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  approve: z.boolean().default(false), // false = preview JSON only; true = save
});

export const RunActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paste_source"), index: z.number().int().min(0), text: z.string().max(100000) }),
  z.object({ action: z.literal("set_no_captions"), index: z.number().int().min(0), value: z.boolean() }),
  z.object({ action: z.literal("stage_notes"), stage: z.string(), notes: z.string().max(50000) }),
  z.object({ action: z.literal("stage_done"), stage: z.string() }),
  z.object({ action: z.literal("stage_blocked"), stage: z.string(), reason: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("start_council") }),
  z.object({ action: z.literal("add_to_queue"), kind: z.string().trim().min(1).max(60), content: z.string().max(50000) }),
  z.object({ action: z.literal("save_to_vault") }),
]);

export const QueueUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  kind: z.string().trim().min(1).max(60),
  content: z.string().max(50000).default(""),
  affiliate_link: z.string().trim().max(500).nullable().default(null),
  scheduled_for: z.string().datetime({ offset: true }).nullable().default(null),
});

export const QueueAdvanceSchema = z.object({ id: z.string().uuid() });
