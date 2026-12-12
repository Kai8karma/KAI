// Row types mirror supabase-schema.sql (v3 data model, docs/spec/MASTER-PROMPT.md).
// Every table has user_id in Postgres for RLS; the API never exposes it.

// ---------- users (profile) ----------
export interface ProfileLink {
  label: string;
  url: string;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  username: string | null; // public partnership page: /p/<username>
  bio: string;
  links: ProfileLink[];
  photo: string | null; // small data: URL (no external image links)
  profile_public: boolean;
  ai_budget: number; // monthly AI-only budget in USD (default 200)
  created_at: string;
}

// ---------- Mesh ----------
export type SubType = "AI" | "Tool" | "Infra";
export type SubStatus = "Active" | "Trial" | "Cancelled";

export type ImageCapability = "none" | "limited" | "more" | "more_complex" | "unlimited";

export interface Subscription {
  id: string;
  name: string;
  type: SubType;
  cost_monthly: number; // in `currency` — never converted
  currency: string; // ISO 4217, e.g. USD, INR
  plan: string; // free-form: Free / Go / Plus / Pro / Business / Enterprise / anything
  model: string; // e.g. GPT-6 Luna
  image_capability: ImageCapability;
  thinking_images: boolean;
  ads: boolean;
  deep_research: boolean;
  status: SubStatus;
  value_score: number; // 1–5
  duplicate_of: string | null; // id of the sub this duplicates (manual flag)
  last_used: string | null; // YYYY-MM-DD
  jobs: string; // comma-separated jobs, used by the duplicate detector
  client_pays: boolean; // client's stack, excluded from your AI budget
  notes: string;
  created_at: string;
}

// ---------- Council ----------
export type Goal = "Repurpose" | "Research" | "Build" | "Publish";
export type SessionStatus = "open" | "finalized" | "no_consensus";
export type VoteType = "Agree" | "Partial" | "Dissent";

export interface FinalAnswer {
  title: string;
  summary: string;
  risks: string;
  next_steps: string;
  sources: string[];
}

export interface CouncilSession {
  id: string;
  code: string; // COUNCIL-YYYY-MM-DD-NNN
  question: string;
  link: string | null;
  goal: Goal;
  master_context_id: string | null;
  prompt_version: string;
  status: SessionStatus;
  final_answer: FinalAnswer | null;
  /** Auto mode: the synthesizer's draft. Pre-fills the Final Answer editor; never final until the human finalizes. */
  draft_final?: FinalAnswer | null;
  /** Target GitHub repo "owner/name" for repo-aware councils and the agent. */
  repo?: string | null;
  /** standard = everyday API models; max = flagship models (~10× cost). */
  tier?: "standard" | "max";
  /** RSI: set by you after the fact; scores the seats that voted. */
  outcome?: "worked" | "failed" | null;
  /** Last agent dispatch for this decision. */
  agent_run?: { status: "dispatched"; at: string; url: string } | null;
  /** Workers AI embedding of question + final answer (bge-m3, 1024-d), for recall by meaning. */
  embedding?: number[] | null;
  dissent_log: string;
  created_at: string;
  finalized_at: string | null;
}

export interface CouncilCard {
  id: string;
  session_id: string;
  model: string;
  answer: string;
  confidence: number; // 0–100 slider
  vote: VoteType | null;
  dissent_reason: string; // required when vote = Dissent
  sources: string[];
  mode: "manual" | "api";
  prompt_version: string;
  created_at: string;
  updated_at: string;
}

// ---------- Affiliates + Earnings ----------
export type AffiliateStatus = "Active" | "Pending" | "Dismissed";

export interface Affiliate {
  id: string;
  program: string;
  platform: string;
  link: string;
  clicks: number;
  signups: number;
  referrals: number | null;
  revenue_attributed: number | null;
  earned: number;
  pending: number | null; // platform's own "pending" figure (informational)
  paid_in_dashboard: number | null; // a dashboard label — NOT money received
  received: number; // only via Mark Received (amount + date + method)
  payout_method: string | null;
  threshold: number | null; // null = unknown → "Need Payouts screenshot"
  next_payout: string | null;
  blocker: string | null;
  next_action: string;
  status: AffiliateStatus;
  created_at: string;
}

export interface EarningRow {
  id: string;
  program_id: string;
  amount: number; // negative received = reversal
  type: "earned" | "received";
  date: string;
  method: string | null;
  note: string;
  created_at: string;
}

// ---------- Vault ----------
export type VaultType = "master_context" | "brief" | "prompt" | "pipeline" | "research";

export interface VaultItem {
  id: string;
  title: string;
  type: VaultType;
  content: string; // markdown
  tags: string[];
  source_link: string | null;
  council_session_id: string | null;
  model_tag: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Pipelines ----------
export type PipelineType = "repurpose" | "research" | "build" | "custom";
export type StageId = "intake" | "retrieve" | "transcribe" | "council" | "create" | "build" | "publish";
export type StageStatus = "done" | "waiting" | "blocked";
export type SourceType = "youtube" | "meta_own" | "meta_public" | "linkedin" | "x" | "web" | "file";

export interface PipelineStep {
  id: StageId;
  label: string;
  provider: string;
}

export interface PipelineDef {
  id: string; // slug, e.g. "repurpose" or "custom-reel-carousel"
  name: string;
  steps: PipelineStep[];
  triggers: string[];
  outputs: string[];
  input: string;
  min_links: number;
  max_links: number;
}

export interface Pipeline {
  id: string;
  name: string;
  type: PipelineType;
  steps_json: PipelineDef;
  status: "active" | "draft";
  last_run: string | null;
  created_at: string;
}

export interface RunSource {
  url: string;
  type: SourceType;
  provider: string;
  mode: "api" | "manual";
  status: StageStatus;
  reason: string;
  no_captions: boolean;
  pasted: string;
}

export interface RunStage extends PipelineStep {
  status: StageStatus;
  reason: string;
  notes: string;
}

export interface RunOutput {
  title: string;
  idea: string;
  sources: RunSource[];
  stages: RunStage[];
  council_session_id: string | null;
  queue_item_ids: string[];
}

export interface PipelineRun {
  id: string;
  pipeline_id: string;
  input_link: string | null;
  output_json: RunOutput;
  status: "running" | "blocked" | "done";
  created_at: string;
  updated_at: string;
}

// ---------- Images (router output) ----------
export type ImageNeed = "text_heavy" | "same_subject" | "quick_variant" | "unsure";

export interface ImageRequest {
  id: string;
  prompt: string;
  need: ImageNeed;
  model: string;
  output_url: string;
  license_note: string;
  council_session_id: string | null;
  created_at: string;
}

// ---------- Publish queue ----------
export type QueueStatus = "Draft" | "Approved" | "Scheduled" | "Published";

export interface QueueItem {
  id: string;
  title: string;
  kind: string; // carousel, linkedin_post, x_thread, reel_script, thumbnail, council_final…
  content: string;
  status: QueueStatus;
  affiliate_link: string | null;
  source: "council" | "pipeline" | "manual";
  source_id: string | null;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string;
}

// ---------- Audit ----------
export interface AuditLog {
  id: string;
  action: string;
  payload_json: Record<string, unknown>;
  created_at: string;
}

export interface Tables {
  users: User;
  subscriptions: Subscription;
  council_sessions: CouncilSession;
  council_cards: CouncilCard;
  affiliates: Affiliate;
  earnings: EarningRow;
  vault_items: VaultItem;
  pipelines: Pipeline;
  pipeline_runs: PipelineRun;
  images: ImageRequest;
  publish_queue: QueueItem;
  audit_logs: AuditLog;
  kg_edges: KgEdge;
  roadmap_items: RoadmapItem;
  news_items: NewsItem;
}

export interface KgEdge {
  id: string;
  src_kind: string;
  src: string;
  rel: string;
  dst_kind: string;
  dst: string;
  session_id: string;
  created_at: string;
}

export interface RoadmapItem {
  id: string;
  repo: string;
  phase: string;
  title: string;
  detail: string;
  kind: "code" | "human";
  status: "todo" | "council" | "building" | "review" | "done";
  position: number;
  session_id: string | null;
  pr_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewsItem {
  id: string;
  source: string;
  kind: "news" | "paper" | "model";
  title: string;
  url: string;
  summary: string;
  published_at: string | null;
  topics: string[];
  code_url: string | null;
  score: number;
  digest: { what: string; production: "ready" | "soon" | "research"; why: string; how_to_use: string; try_it: string; model: string } | null;
  created_at: string;
}

export type TableName = keyof Tables;
export type Insert<T extends TableName> = Omit<Tables[T], "id" | "created_at"> & { id?: string };

// ---------- API shapes ----------
export interface SessionDetail {
  session: CouncilSession;
  cards: CouncilCard[];
}

export interface AffiliateWithTotals extends Affiliate {
  outstanding: number;
  cashout_ready: number;
}

export interface MoneyTotals {
  earned: number;
  received: number;
  pending: number; // Earned − Received
  cashout_ready: number;
  reinvest_available: number;
}

export interface AffiliatesResponse {
  programs: AffiliateWithTotals[];
  totals: MoneyTotals;
}

export interface EarningsResponse extends AffiliatesResponse {
  events: EarningRow[];
  monthly: Array<{ month: string; earned: number; received: number }>;
}

export interface ApiError {
  error: string;
  code: string;
  session_id?: string;
}
