import { formatMoney } from "@/lib/money";
import type { MoneyTotals } from "@/lib/types";

/** Earned = gray, Received = green only when > 0 (else gray "Nothing disbursed yet"). */
export function EarningsKPI({ t }: { t: MoneyTotals }) {
  const items: Array<{ label: string; value: number; tone: string; note?: string }> = [
    { label: "Total Earned", value: t.earned, tone: "text-fg/80" },
    { label: "Total Received", value: t.received, tone: t.received > 0 ? "text-received" : "text-muted", note: t.received > 0 ? undefined : "Nothing disbursed yet" },
    { label: "Pending", value: t.pending, tone: "text-partial", note: "Earned − Received" },
    { label: "Cashout Ready", value: t.cashout_ready, tone: t.cashout_ready > 0 ? "text-received" : "text-muted", note: t.cashout_ready > 0 ? undefined : "Blockers first" },
    { label: "Reinvest Available", value: t.reinvest_available, tone: t.reinvest_available > 0 ? "text-brand" : "text-muted", note: t.received > 0 ? undefined : "Locked until Received > 0" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((i, idx) => (
        <div key={i.label} className={`min-w-0 rounded-card border border-line bg-card p-3 ${idx === 0 ? "col-span-2 sm:col-span-1" : ""}`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{i.label}</p>
          <p className={`mt-1 font-mono text-xl font-bold tnum ${i.tone}`}>{formatMoney(i.value)}</p>
          {i.note && <p className="text-[11px] text-muted">{i.note}</p>}
        </div>
      ))}
    </div>
  );
}
