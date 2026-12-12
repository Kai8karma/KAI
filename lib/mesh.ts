import { z } from "zod";
import { sum } from "./money";
import type { CouncilCard, Subscription } from "./types";

export type CurrencyTotals = Record<string, number>;

function byCurrency(subs: Subscription[]): CurrencyTotals {
  const out: CurrencyTotals = {};
  for (const s of subs) out[s.currency] = sum([out[s.currency] ?? 0, s.cost_monthly]);
  return out;
}

/** "$39.99 + ₹399.00" — currencies are kept separate, never converted. */
export function formatTotals(t: CurrencyTotals, base = "USD"): string {
  const keys = Object.keys(t).filter((k) => t[k] !== 0 || k === base);
  if (!keys.includes(base)) keys.unshift(base);
  keys.sort((a, b) => (a === base ? -1 : b === base ? 1 : a.localeCompare(b)));
  return keys.map((k) => formatCurrency(t[k] ?? 0, k)).join(" + ");
}

export function formatCurrency(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

/**
 * Monthly cost of non-cancelled subs, per currency. AI-only totals exclude Tool/Infra and anything
 * the client pays for. The AI budget is in USD and is compared against the USD total only.
 */
export function meshTotals(subs: Subscription[], budget: number) {
  const live = subs.filter((s) => s.status !== "Cancelled");
  const mine = live.filter((s) => !s.client_pays);
  const ai = byCurrency(mine.filter((s) => s.type === "AI"));
  const aiUsd = ai.USD ?? 0;
  return {
    ai_total: aiUsd,
    ai_totals: ai,
    ai_total_label: formatTotals(ai),
    my_totals: byCurrency(mine),
    my_total_label: formatTotals(byCurrency(mine)),
    client_totals: byCurrency(live.filter((s) => s.client_pays)),
    budget,
    budget_left: sum([budget, -aiUsd]),
  };
}
export type MeshTotals = ReturnType<typeof meshTotals>;

/** Reference defaults for ChatGPT plans (Dec 2026). A prefill only — every field stays editable. */
export const PLAN_DEFAULTS: Record<string, Pick<Subscription, "cost_monthly" | "currency" | "model" | "image_capability" | "thinking_images" | "ads" | "deep_research">> = {
  Free: { cost_monthly: 0, currency: "USD", model: "GPT-6 Luna", image_capability: "limited", thinking_images: false, ads: true, deep_research: false },
  Go: { cost_monthly: 8, currency: "USD", model: "GPT-6 Luna", image_capability: "more", thinking_images: false, ads: true, deep_research: false },
  Plus: { cost_monthly: 20, currency: "USD", model: "GPT-6 Sol", image_capability: "more_complex", thinking_images: true, ads: false, deep_research: true },
  Pro: { cost_monthly: 200, currency: "USD", model: "GPT-6 Sol + Pro Astra", image_capability: "unlimited", thinking_images: true, ads: false, deep_research: true },
};
export const PLAN_OPTIONS = ["Free", "Go", "Plus", "Pro", "Business", "Enterprise", "Other"] as const;
export const IMAGE_CAPABILITIES = ["none", "limited", "more", "more_complex", "unlimited"] as const;

const ALIASES: Record<string, string[]> = { gemini: ["gemini", "google"], chatgpt: ["chatgpt", "openai"], openrouter: ["openrouter"] };

/** The Mesh row that backs a Council seat (e.g. "chatgpt" → "ChatGPT Go"). Live rows only. */
export function subForModel(model: string, subs: Subscription[]): Subscription | undefined {
  const key = model.toLowerCase().split(/[-\s]/)[0] ?? "";
  const names = ALIASES[key] ?? [key];
  return subs.find((s) => s.status !== "Cancelled" && names.some((n) => s.name.toLowerCase().startsWith(n)));
}

const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

export function jobs(list: string): string[] {
  return list.split(/[,;/]/).map(norm).filter(Boolean);
}

export interface Duplicate {
  a: string;
  b: string;
  reason: string;
}

/** Flags two live subs that do the same job, or a manual "Duplicate Of". Suggest — never auto-cancel. */
export function findDuplicates(subs: Subscription[]): Duplicate[] {
  const live = subs.filter((s) => s.status !== "Cancelled");
  const byId = new Map(subs.map((s) => [s.id, s]));
  const out: Duplicate[] = [];
  const seen = new Set<string>();
  const add = (a: Subscription, b: Subscription, reason: string) => {
    const key = [a.id, b.id].sort().join(":");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ a: a.name, b: b.name, reason });
  };
  for (const s of live) {
    const d = s.duplicate_of ? byId.get(s.duplicate_of) : undefined;
    if (d) add(s, d, "marked as duplicate");
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i];
      const b = live[j];
      if (!a || !b) continue;
      const bj = new Set(jobs(b.jobs));
      const shared = jobs(a.jobs).filter((x) => bj.has(x));
      if (shared.length) add(a, b, `both do: ${shared.join(", ")}`);
    }
  }
  return out;
}

/** Uses = Council cards whose model matches the sub's first word (e.g. "Claude Pro" ↔ "claude"). */
export function usesFor(sub: Subscription, cards: Pick<CouncilCard, "model">[], extraModels: string[] = []): number {
  const key = sub.name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!key) return 0;
  return [...cards.map((c) => c.model), ...extraModels].filter((m) => m.toLowerCase().includes(key)).length;
}

export function roi(cost: number, uses: number, currency = "USD"): string {
  if (cost === 0) return uses ? `free · ${uses} uses` : "free";
  if (uses === 0) return "no uses yet";
  return `${formatCurrency(cost / uses, currency)}/use`;
}

export function toCsv(subs: Subscription[]): string {
  const byId = new Map(subs.map((s) => [s.id, s.name]));
  const head = ["Name", "Type", "Plan", "Model", "Cost/mo", "Currency", "Status", "Last Used", "Value Score", "Duplicate Of", "Client Pays", "Jobs"];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = subs.map((s) =>
    [s.name, s.type, s.plan, s.model, s.cost_monthly.toFixed(2), s.currency, s.status, s.last_used ?? "", String(s.value_score), s.duplicate_of ? byId.get(s.duplicate_of) ?? "" : "", s.client_pays ? "yes" : "no", s.jobs]
      .map(esc)
      .join(","),
  );
  return [head.join(","), ...rows].join("\n");
}

export const SubscriptionSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  type: z.enum(["AI", "Tool", "Infra"]),
  cost_monthly: z.number().nonnegative().max(10_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "3-letter currency code, e.g. USD, INR").default("USD"),
  plan: z.string().trim().max(60).default(""),
  model: z.string().trim().max(100).default(""),
  image_capability: z.enum(IMAGE_CAPABILITIES).default("none"),
  thinking_images: z.boolean().default(false),
  ads: z.boolean().default(false),
  deep_research: z.boolean().default(false),
  status: z.enum(["Active", "Trial", "Cancelled"]),
  value_score: z.number().int().min(1).max(5),
  duplicate_of: z.string().uuid().nullable().default(null),
  last_used: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  jobs: z.string().trim().max(300).default(""),
  client_pays: z.boolean().default(false),
  notes: z.string().trim().max(1000).default(""),
});
