"use client";
import { formatMoney } from "@/lib/money";
import type { AffiliateWithTotals } from "@/lib/types";
import { Button, CopyButton } from "./ui";

/** Received is green only when > 0; otherwise gray with "Nothing disbursed yet". */
export function ReceivedValue({ n }: { n: number }) {
  return n > 0 ? <span className="font-semibold text-received">{formatMoney(n)}</span> : <span className="text-muted">$0 · Nothing disbursed yet</span>;
}

export function AffiliateTable({ programs, onEdit, onReceive }: { programs: AffiliateWithTotals[]; onEdit: (a: AffiliateWithTotals) => void; onReceive: (a: AffiliateWithTotals) => void }) {
  return (
    <>
      {/* Mobile cards */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {programs.map((a) => (
          <div key={a.id} className="min-w-0 space-y-3 rounded-card border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-semibold">{a.program}</p>
              <p className="text-xs text-muted">{a.platform}</p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ["Clicks", a.clicks],
                ["Signups", a.signups],
                ["Referrals", a.referrals ?? "—"],
              ].map(([l, v]) => (
                <div key={String(l)} className="rounded-xl bg-bg p-2">
                  <p className="text-lg font-bold">{v}</p>
                  <p className="text-xs text-muted">{l}</p>
                </div>
              ))}
            </div>
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-muted">Earned</dt>
              <dd className="text-right">{formatMoney(a.earned)}</dd>
              <dt className="text-muted">Received</dt>
              <dd className="text-right">
                <ReceivedValue n={a.received} />
              </dd>
              {a.paid_in_dashboard ? (
                <>
                  <dt className="text-muted">Dashboard “Paid”</dt>
                  <dd className="text-right text-xs text-partial">{formatMoney(a.paid_in_dashboard)} — not received</dd>
                </>
              ) : null}
              <dt className="text-muted">Payout method</dt>
              <dd className="text-right">{a.payout_method ?? "—"}</dd>
              <dt className="text-muted">Threshold</dt>
              <dd className="text-right">{a.threshold === null ? <span className="text-xs text-partial">Need Payouts screenshot</span> : formatMoney(a.threshold)}</dd>
              <dt className="text-muted">Next payout</dt>
              <dd className="text-right">{a.next_payout ?? "—"}</dd>
            </dl>
            {a.blocker && <p className="rounded-xl border border-partial/40 bg-partial/10 p-2 text-sm text-partial">Blocker: {a.blocker}</p>}
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{a.link || "No link — add yours via Edit"}</p>
              {a.link && <CopyButton text={a.link} label="Copy" />}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button tone="ghost" onClick={() => onEdit(a)}>
                Edit
              </Button>
              <Button tone="green" disabled={a.outstanding <= 0} onClick={() => onReceive(a)}>
                Mark Received
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-card border border-line md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-card text-xs uppercase text-muted">
            <tr>
              {["Program", "Link", "Clicks", "Signups", "Referrals", "Earned", "Received", "Payout", "Threshold", "Next payout", "Blocker", ""].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {programs.map((a) => (
              <tr key={a.id} className="border-t border-line align-top">
                <td className="px-3 py-2 font-semibold">{a.program}</td>
                <td className="px-3 py-2">{a.link ? <CopyButton text={a.link} label="Copy" /> : <span className="text-muted">—</span>}</td>
                <td className="px-3 py-2">{a.clicks}</td>
                <td className="px-3 py-2">{a.signups}</td>
                <td className="px-3 py-2">{a.referrals ?? "—"}</td>
                <td className="px-3 py-2">{formatMoney(a.earned)}</td>
                <td className="px-3 py-2">
                  <ReceivedValue n={a.received} />
                </td>
                <td className="px-3 py-2">{a.payout_method ?? "—"}</td>
                <td className="px-3 py-2">{a.threshold === null ? <span className="text-xs text-partial">Need Payouts screenshot</span> : formatMoney(a.threshold)}</td>
                <td className="px-3 py-2">{a.next_payout ?? "—"}</td>
                <td className="px-3 py-2 text-partial">{a.blocker ?? "—"}</td>
                <td className="space-y-1 px-3 py-2">
                  <Button tone="ghost" className="w-full" onClick={() => onEdit(a)}>
                    Edit
                  </Button>
                  <Button tone="green" className="w-full" disabled={a.outstanding <= 0} onClick={() => onReceive(a)}>
                    Received
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
