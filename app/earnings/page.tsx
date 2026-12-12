"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { revertibleReceived } from "@/lib/affiliates";
import { allocate, formatMoney, splitIsValid, type Split } from "@/lib/money";
import { usePrefs, useUi } from "@/lib/store";
import type { AffiliateWithTotals, EarningRow, EarningsResponse } from "@/lib/types";
import { EarnedReceivedBars, ProgramDonut } from "@/components/Charts";
import { EarningsKPI } from "@/components/EarningsKPI";
import { MarkReceived } from "@/components/MarkReceived";
import { Button, Card, ErrorNote, Field, Input, Loading, PageHeader, Sheet } from "@/components/ui";

export default function EarningsPage() {
  const q = useQuery({ queryKey: ["earnings"], queryFn: () => api<EarningsResponse>("/api/earnings") });
  const [receiving, setReceiving] = useState<AffiliateWithTotals | null>(null);
  const [reverting, setReverting] = useState<EarningRow | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote error={q.error} />;
  const d = q.data;
  const names = new Map(d.programs.map((p) => [p.id, p.program]));
  const queue = d.programs.filter((p) => p.outstanding > 0 && p.status !== "Dismissed");
  const revertible = new Set(revertibleReceived(d.events).map((e) => e.id));
  const received = d.events.filter((e) => e.type === "received");

  return (
    <>
      <PageHeader title="Earnings" sub="No fake numbers. Only Received money gets reinvested." />
      <div className="space-y-5">
        <EarningsKPI t={d.totals} />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Card>
            <h2 className="mb-2 font-bold">Earned vs Received</h2>
            <EarnedReceivedBars data={d.monthly} />
          </Card>
          <Card>
            <h2 className="mb-2 font-bold">By program</h2>
            <ProgramDonut data={d.programs.map((p) => ({ label: p.program, value: p.earned }))} />
          </Card>
        </div>

        <section aria-labelledby="cq" className="space-y-2">
          <h2 id="cq" className="font-bold">
            Cashout Queue
          </h2>
          {queue.length === 0 && <p className="text-sm text-muted">Nothing waiting.</p>}
          {queue.map((p) => (
            <Card key={p.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{p.program}</p>
                <p className="font-bold text-partial">{formatMoney(p.outstanding)}</p>
              </div>
              <p className="text-sm">
                <span className="text-muted">Blocker: </span>
                {p.blocker ?? (p.threshold === null ? "Need Payouts screenshot to confirm threshold" : p.cashout_ready > 0 ? "None — ready" : "Below threshold")}
              </p>
              {p.paid_in_dashboard ? <p className="text-xs text-partial">{formatMoney(p.paid_in_dashboard)} shows “Paid” in the dashboard — not counted until you confirm it landed.</p> : null}
              <div className="grid grid-cols-2 gap-2">
                <Link href="/affiliates" className="flex min-h-tap items-center justify-center rounded-xl border border-line text-sm font-semibold">
                  Fix Blocker
                </Link>
                <Button tone="green" onClick={() => setReceiving(p)}>
                  Mark Received
                </Button>
              </div>
            </Card>
          ))}
        </section>

        <Reinvest received={d.totals.received} />

        <section aria-labelledby="hist" className="space-y-2">
          <h2 id="hist" className="font-bold">
            Received history
          </h2>
          {received.length === 0 ? (
            <p className="text-sm text-muted">Nothing disbursed yet.</p>
          ) : (
            received.map((e) => (
              <Card key={e.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${e.amount < 0 ? "text-dissent" : "text-received"}`}>
                    {e.amount < 0 ? "−" : "+"}
                    {formatMoney(Math.abs(e.amount))} · {names.get(e.program_id) ?? "?"}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {e.date} · {e.method ?? "—"} · {e.note}
                  </p>
                </div>
                {revertible.has(e.id) && (
                  <Button tone="ghost" onClick={() => setReverting(e)}>
                    Revert
                  </Button>
                )}
              </Card>
            ))
          )}
        </section>
      </div>
      {receiving && <MarkReceived program={receiving} onClose={() => setReceiving(null)} />}
      {reverting && <Revert event={reverting} onClose={() => setReverting(null)} />}
    </>
  );
}

function Revert({ event, onClose }: { event: EarningRow; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title={`Revert ${formatMoney(event.amount)} received`}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(`/api/affiliates/${event.program_id}/revert-received`, { body: { event_id: event.id, reason } });
            await Promise.all([qc.invalidateQueries({ queryKey: ["earnings"] }), qc.invalidateQueries({ queryKey: ["affiliates"] })]);
            toast("Reverted");
            onClose();
          } catch (e2) {
            setErr(e2);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-muted">History is kept: a reversal row is added and audit-logged.</p>
        <Field label="Reason">
          <Input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. test entry" />
        </Field>
        <ErrorNote error={err} />
        <Button type="submit" tone="danger" className="w-full" disabled={busy || !reason.trim()}>
          Revert
        </Button>
      </form>
    </Sheet>
  );
}

const BUCKETS: Array<{ k: keyof Split; label: string; color: string }> = [
  { k: "reinvest", label: "Reinvest in Stack", color: "bg-brand" },
  { k: "save", label: "Save", color: "bg-muted" },
  { k: "cashout", label: "Cashout", color: "bg-received" },
];

function Reinvest({ received }: { received: number }) {
  const { split, setSplit } = usePrefs();
  const [draft, setDraft] = useState<Split>(split);
  if (received <= 0) {
    return (
      <Card className="space-y-1 border-dashed">
        <h2 className="font-bold">🔒 Reinvest Plan</h2>
        <p className="text-sm text-muted">Locked until Received &gt; $0. Earned money isn’t spendable — mark a payout Received to unlock {split.reinvest}/{split.save}/{split.cashout}.</p>
      </Card>
    );
  }
  const a = allocate(received, split);
  const valid = splitIsValid(draft);
  return (
    <Card className="space-y-4">
      <h2 className="font-bold">Reinvest Plan</h2>
      <p className="text-sm text-muted">
        Received: <b className="text-received">{formatMoney(received)}</b>
      </p>
      {BUCKETS.map((b) => (
        <div key={b.k} className="space-y-1">
          <div className="flex justify-between text-sm">
            <span>
              {b.label} · {split[b.k]}%
            </span>
            <b>{formatMoney(a[b.k])}</b>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-line">
            <div className={`h-full ${b.color}`} style={{ width: `${split[b.k]}%` }} />
          </div>
        </div>
      ))}
      <div className="grid grid-cols-3 gap-2">
        {BUCKETS.map((b) => (
          <Field key={b.k} label={`${b.label.split(" ")[0]} %`}>
            <Input inputMode="numeric" value={draft[b.k]} onChange={(e) => setDraft({ ...draft, [b.k]: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })} />
          </Field>
        ))}
      </div>
      {!valid && <p className="text-sm text-dissent">Must add up to 100 (now {draft.reinvest + draft.save + draft.cashout}).</p>}
      <Button className="w-full" disabled={!valid} onClick={() => setSplit(draft)}>
        Save split
      </Button>
    </Card>
  );
}
