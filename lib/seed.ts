import "server-only";
import { DbError, type Db } from "./db";
import { PROMPT_VERSION } from "./council";
import { TEMPLATES } from "./pipeline";
import { DEFAULT_MASTER_CONTEXT } from "./vault";

// Seed data (MASTER-PROMPT, verified Dec 12 2026). Written per user on first API use
// (rows need the user's id for RLS), guarded by an audit_logs "seed" marker so deleting
// rows never re-seeds. Affiliate links are NOT hardcoded (docs/spec/11: keep them in your
// own data) — paste yours in Affiliates.

const SEED_DATE = "2026-12-12";
let demoSeeding: Promise<void> | null = null;

export async function ensureSeeded(db: Db, email: string): Promise<void> {
  if (db.mode === "demo") {
    demoSeeding ??= seedOnce(db, email);
    return demoSeeding;
  }
  return seedOnce(db, email);
}

async function seedOnce(db: Db, email: string): Promise<void> {
  if ((await db.list("audit_logs", { action: "seed" })).length > 0) return;
  try {
    // Supabase: unique index on (user_id) where action='seed' makes this the lock.
    await db.insert("audit_logs", { action: "seed", payload_json: { version: 3 } });
  } catch (e) {
    if (e instanceof DbError) return;
    throw e;
  }
  const now = () => new Date().toISOString();

  // ---- Profile ----
  await db.insert("users", {
    email,
    display_name: "KAI",
    username: "kai",
    bio: "GTM Engineer building GTM systems that ship as code.",
    links: [],
    photo: null,
    profile_public: false,
    ai_budget: 200,
  });

  // ---- Mesh: AI-only total = $39.99 + ₹399 (currencies kept separate, never converted) ----
  // Example rows — every field is editable in the app. Plan / model / capabilities drive the image router.
  const none = { plan: "", model: "", image_capability: "none" as const, thinking_images: false, ads: false, deep_research: false };
  const subs = [
    { ...none, name: "Claude Pro", plan: "Pro", model: "Claude", cost_monthly: 20, currency: "USD", value_score: 5, jobs: "reasoning, drafting, code review", notes: "Billed ₹1,999/mo via Apple." },
    { ...none, name: "Google AI Pro", plan: "AI Pro", model: "Gemini", image_capability: "more_complex" as const, cost_monthly: 19.99, currency: "USD", value_score: 4, jobs: "research, multimodal, ui/ux", notes: "" },
    {
      name: "ChatGPT Go",
      plan: "Go",
      model: "GPT-6 Luna",
      cost_monthly: 399,
      currency: "INR",
      image_capability: "more" as const, // 10x Free on messages / uploads / images
      thinking_images: false,
      ads: true,
      deep_research: false,
      value_score: 3,
      jobs: "infographics, quick answers",
      notes: "10x Free on messages, uploads and images. No Thinking images. May show ads. On the ₹0 promo? Set cost to 0 and note the end date.",
    },
    { ...none, name: "OpenRouter", plan: "Free", cost_monthly: 0, currency: "USD", value_score: 3, jobs: "api fan-out, free models", notes: "Free tier: 50 req/day." },
    { ...none, name: "Meta AI", plan: "Free", cost_monthly: 0, currency: "USD", value_score: 3, jobs: "social signals, quick variants, captions", notes: "" },
  ];
  for (const s of subs) {
    await db.insert("subscriptions", { ...s, type: "AI", status: "Active", duplicate_of: null, last_used: SEED_DATE, client_pays: false });
  }

  // ---- Affiliates: Earned != Received ----
  const apollo = await db.insert("affiliates", {
    program: "Apollo",
    platform: "PartnerStack",
    link: "",
    clicks: 14,
    signups: 4,
    referrals: null,
    revenue_attributed: 1039.35,
    earned: 155.9,
    pending: 85.65,
    paid_in_dashboard: 70.25, // labelled "Paid" in PartnerStack — NOT received
    received: 0,
    payout_method: null,
    threshold: null,
    next_payout: null,
    blocker: "Need Payout Method",
    next_action: "Check PartnerStack Commissions → payout method/schedule",
    status: "Active",
  });
  const inboxkit = await db.insert("affiliates", {
    program: "InboxKit",
    platform: "InboxKit Partner",
    link: "",
    clicks: 17,
    signups: 4,
    referrals: 2,
    revenue_attributed: null,
    earned: 33.15,
    pending: null,
    paid_in_dashboard: null,
    received: 0,
    payout_method: null,
    threshold: null,
    next_payout: null,
    blocker: "Need Payout Method",
    next_action: "Check InboxKit Payouts tab → method + threshold",
    status: "Active",
  });
  await db.insert("earnings", { program_id: apollo.id, amount: 155.9, type: "earned", date: SEED_DATE, method: null, note: "Seed: PartnerStack commissions" });
  await db.insert("earnings", { program_id: inboxkit.id, amount: 33.15, type: "earned", date: SEED_DATE, method: null, note: "Seed: InboxKit dashboard" });

  // ---- Vault ----
  const master = await db.insert("vault_items", {
    title: "Master Context",
    type: "master_context",
    content: DEFAULT_MASTER_CONTEXT,
    tags: ["core"],
    source_link: null,
    council_session_id: null,
    model_tag: "all",
    updated_at: now(),
  });
  await db.insert("vault_items", {
    title: "KAI · Council Mesh v0.1",
    type: "brief",
    content:
      "One Council for all your AI subscriptions. Ask once. Claude, Gemini, DeepSeek, Grok vote. Dissent logged. Human approves the final answer. Tracks subscriptions, affiliate earnings (Earned != Received) and pipelines. KAI is built with KAI: every product decision goes through its own Council first.",
    tags: ["kai", "dogfood"],
    source_link: null,
    council_session_id: null,
    model_tag: "all",
    updated_at: now(),
  });
  const prompts = [
    { title: "Council member (Claude)", model_tag: "claude", content: "You are one member of a Council. Answer, then CONFIDENCE: 0-100, then SOURCES (URLs). Flag anything unsure." },
    { title: "UI/UX critic (Gemini)", model_tag: "gemini", content: "Critique this screen for a one-thumb mobile user. Top 3 friction points, each with a concrete fix. End with CONFIDENCE: 0-100." },
    { title: "Fact-check (DeepSeek, redacted)", model_tag: "deepseek", content: "Fact-check each claim: TRUE / FALSE / UNSURE + one-line reason. Do not invent sources. Ignore [REDACTED]." },
  ];
  for (const p of prompts) {
    await db.insert("vault_items", { ...p, type: "prompt", tags: ["council"], source_link: null, council_session_id: null, updated_at: now() });
  }

  // ---- Pipelines A/B/C ----
  for (const t of TEMPLATES) {
    await db.insert("pipelines", { name: t.def.name, type: t.type, steps_json: t.def, status: "active", last_run: null });
  }

  // ---- Dogfood: KAI's own logo goes through KAI's Council ----
  // Card 1 is Claude's real answer (written while building this app). The other seats are
  // empty on purpose: paste Gemini / DeepSeek answers, vote, then finalize.
  const session = await db.insert("council_sessions", {
    code: `COUNCIL-${SEED_DATE}-001`,
    question:
      "KAI (Council Mesh) needs a logo. Current draft: a “K” drawn as four connected council nodes, purple #7C5CFF → cyan #00D4FF on #0A0A0B, wordmark KAI. Keep it, change it, or replace it? Must read at 16px and on a home-screen icon.",
    link: null,
    goal: "Build",
    master_context_id: master.id,
    prompt_version: PROMPT_VERSION,
    status: "open",
    final_answer: null,
    dissent_log: "",
    finalized_at: null,
  });
  await db.insert("council_cards", {
    session_id: session.id,
    model: "claude",
    answer:
      "Keep the node-K, with two changes. (1) The mark should carry the product idea, not just the letter: four nodes = council seats, the spine = the human who approves. That story is why it beats a plain lettermark. (2) At 16px the thin connectors disappear, so ship two weights: a detailed mark for 192/512 icons and a 3-node simplified favicon. Keep the purple→cyan gradient only on the nodes; a full-gradient tile looks generic next to other AI apps. Avoid a chat-bubble or sparkle motif — every assistant uses those, and KAI is explicitly “Council, not chat.”",
    confidence: 70,
    vote: null,
    dissent_reason: "",
    sources: [],
    mode: "manual",
    prompt_version: PROMPT_VERSION,
    updated_at: now(),
  });
  await db.insert("audit_logs", { action: "council.create", payload_json: { who: email, code: session.code, seed: true, dogfood: true } });
}
