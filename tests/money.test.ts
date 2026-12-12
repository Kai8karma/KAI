import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, outstanding, allocate, splitIsValid, DEFAULT_SPLIT } from "../lib/money.ts";
import { affiliatesResponse, cashoutReady } from "../lib/affiliates.ts";
import type { Affiliate } from "../lib/types.ts";

const aff = (p: Partial<Affiliate>): Affiliate => ({
  id: "a", program: "P", platform: "", link: "", clicks: 0, signups: 0, referrals: null, revenue_attributed: null, earned: 0,
  pending: null, paid_in_dashboard: null, received: 0, payout_method: null, threshold: null, next_payout: null,
  blocker: null, next_action: "", status: "Active", created_at: "", ...p,
});

test("seed acceptance numbers", () => {
  const r = affiliatesResponse([
    aff({ program: "Apollo", earned: 155.9, paid_in_dashboard: 70.25, blocker: "Need Payout Method" }),
    aff({ program: "InboxKit", earned: 33.15, blocker: "Need Payout Method" }),
  ]);
  assert.equal(r.totals.earned, 189.05);
  assert.equal(r.totals.received, 0);
  assert.equal(r.totals.pending, 189.05);
  assert.equal(r.totals.cashout_ready, 0);
  assert.equal(r.totals.reinvest_available, 0); // locked until Received > 0
});

test("paid-in-dashboard never counts as received", () => {
  assert.equal(outstanding(155.9, 0), 155.9);
});

test("cashout ready needs no blocker AND known, met threshold", () => {
  assert.equal(cashoutReady(aff({ earned: 50, blocker: "Need KYC", threshold: 10 })), 0);
  assert.equal(cashoutReady(aff({ earned: 50, threshold: null })), 0);
  assert.equal(cashoutReady(aff({ earned: 5, threshold: 10 })), 0);
  assert.equal(cashoutReady(aff({ earned: 50, received: 10, threshold: 25 })), 40);
});

test("reinvest split 50/30/20 sums exactly", () => {
  const a = allocate(189.05, DEFAULT_SPLIT);
  assert.equal(sum([a.reinvest, a.save, a.cashout]), 189.05);
  assert.equal(a.save, 56.71);
  assert.equal(a.cashout, 37.81);
  assert.ok(splitIsValid(DEFAULT_SPLIT));
  assert.ok(!splitIsValid({ reinvest: 50, save: 30, cashout: 30 }));
});
