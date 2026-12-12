// Affiliates + earnings domain. RULE: Earned != Received.
// `received` is never accepted by the upsert endpoint and never computed from
// `paid_in_dashboard`. Only mark-received / revert-received change it.
import { z } from "zod";
import { allocate, DEFAULT_SPLIT, outstanding, sum, type Split } from "./money";
import type { Affiliate, AffiliatesResponse, AffiliateWithTotals, EarningRow, EarningsResponse } from "./types";

/**
 * Cashout Ready: money you can actually withdraw now = Pending, but only when there is
 * no blocker AND the threshold is known AND met. Unknown threshold ⇒ not ready.
 */
export function cashoutReady(a: Affiliate): number {
  const p = outstanding(a.earned, a.received);
  if (p <= 0 || (a.blocker ?? "").trim() || a.threshold === null) return 0;
  return p >= a.threshold ? p : 0;
}

export function withTotals(a: Affiliate): AffiliateWithTotals {
  return { ...a, outstanding: outstanding(a.earned, a.received), cashout_ready: cashoutReady(a) };
}

export function affiliatesResponse(rows: Affiliate[], split: Split = DEFAULT_SPLIT): AffiliatesResponse {
  const programs = rows.map(withTotals);
  const received = sum(programs.map((p) => p.received));
  return {
    programs,
    totals: {
      earned: sum(programs.map((p) => p.earned)),
      received,
      pending: sum(programs.map((p) => p.outstanding)),
      cashout_ready: sum(programs.map((p) => p.cashout_ready)),
      // Only Received money is reinvestable. 0 ⇒ Reinvest Plan stays locked.
      reinvest_available: received > 0 ? allocate(received, split).reinvest : 0,
    },
  };
}

/** Monthly Earned vs Received series for the bar chart. */
export function monthlySeries(events: EarningRow[]): EarningsResponse["monthly"] {
  const m = new Map<string, { earned: number; received: number }>();
  for (const e of events) {
    const k = e.date.slice(0, 7);
    const cur = m.get(k) ?? { earned: 0, received: 0 };
    if (e.type === "earned") cur.earned = sum([cur.earned, e.amount]);
    else cur.received = sum([cur.received, e.amount]);
    m.set(k, cur);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v }));
}

/** Received rows that can still be reverted (positive, not already reversed). */
export function revertibleReceived(events: EarningRow[]): EarningRow[] {
  const reversed = new Set(events.filter((e) => e.type === "received" && e.amount < 0).map((e) => e.note.match(/reversal of ([0-9a-f-]{36})/i)?.[1]));
  return events.filter((e) => e.type === "received" && e.amount > 0 && !reversed.has(e.id));
}

const money = z.number().nonnegative().max(10_000_000);
const optMoney = money.nullable().default(null);

// No `received` field: zod strips unknown keys, so { received: 999 } has no effect.
export const AffiliateUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  program: z.string().trim().min(1).max(100),
  platform: z.string().trim().max(100).default(""),
  link: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https:\/\//.test(v), "Link must start with https://")
    .default(""),
  clicks: z.number().int().nonnegative().default(0),
  signups: z.number().int().nonnegative().default(0),
  referrals: z.number().int().nonnegative().nullable().default(null),
  revenue_attributed: optMoney,
  earned: money.default(0),
  pending: optMoney,
  paid_in_dashboard: optMoney,
  payout_method: z.string().trim().max(100).nullable().default(null),
  threshold: optMoney,
  next_payout: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  blocker: z.string().trim().max(300).nullable().default(null),
  next_action: z.string().trim().max(300).default(""),
  status: z.enum(["Active", "Pending", "Dismissed"]).default("Active"),
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((d) => d <= new Date().toISOString().slice(0, 10), "Date cannot be in the future");

export const MarkReceivedSchema = z.object({
  amount: z.number().positive().max(10_000_000),
  method: z.string().trim().min(1, "Method is required (e.g. PayPal, Bank)").max(100),
  date: isoDate,
  note: z.string().trim().max(300).optional().default(""),
});

export const RevertReceivedSchema = z.object({
  event_id: z.string().uuid(),
  reason: z.string().trim().min(1, "Reason is required").max(300),
});

export const ProfileSchema = z.object({
  display_name: z.string().trim().max(100).default(""),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,32}$/, "2–32 chars: a-z, 0-9, _ or -")
    .nullable()
    .default(null),
  bio: z.string().trim().max(500).default(""),
  links: z
    .array(z.object({ label: z.string().trim().min(1).max(40), url: z.string().trim().url().max(500).refine((u) => u.startsWith("https://"), "https only") }))
    .max(10)
    .default([]),
  photo: z
    .string()
    .max(300000, "Photo too large (max ~200 KB)")
    .refine((p) => /^data:image\/(png|jpeg|webp);base64,/.test(p), "Photo must be a PNG/JPEG/WebP upload")
    .nullable()
    .default(null),
  profile_public: z.boolean().default(false),
  ai_budget: z.number().nonnegative().max(100000).default(200),
});

export const BLOCKER_SUGGESTIONS = ["Need Payout Method", "Need KYC", "Below Threshold", "Monthly schedule", "Hold"] as const;
