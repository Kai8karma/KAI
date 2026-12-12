"use client";
import { useState } from "react";
import { formatMoney } from "@/lib/money";

// Palettes validated with the dataviz validator (dark #141416 + light #FFFFFF surfaces).
// Earned is deliberately neutral gray (master prompt: "Earned gray"); validator: CVD + contrast pass, chroma floor fails by design.
const EARNED = "#8E8E93";
const RECEIVED = "#16A34A";
export const CATEGORICAL = ["#7C5CFF", "#00A8CC", "#D9529B", "#9A8F1A"] as const; // fixed order; 5th+ → "Other"
const OTHER = "#71717A";

function Legend({ items }: { items: Array<{ label: string; color: string; value?: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden="true" />
          <span>{i.label}</span>
          {i.value && <span className="text-muted">{i.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Earned vs Received per month — grouped bars, one y-axis, 2px gap, 4px rounded tops, hover tooltip. */
export function EarnedReceivedBars({ data }: { data: Array<{ month: string; earned: number; received: number }> }) {
  const [hover, setHover] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  if (!data.length) return <p className="text-sm text-muted">No earnings yet.</p>;
  const W = 320;
  const H = 160;
  const pad = { l: 8, r: 8, t: 12, b: 22 };
  const max = Math.max(1, ...data.flatMap((d) => [d.earned, d.received]));
  const groupW = (W - pad.l - pad.r) / data.length;
  const barW = Math.min(28, (groupW - 12) / 2);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const base = H - pad.b;
  const bar = (x: number, v: number, color: string) => {
    const top = y(v);
    const h = Math.max(0, base - top);
    const r = Math.min(4, h);
    return h <= 0 ? null : <path d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${base} Z`} fill={color} />;
  };
  const hovered = data.find((d) => d.month === hover);

  return (
    <figure className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Legend items={[{ label: "Earned", color: EARNED }, { label: "Received", color: RECEIVED }]} />
        <button type="button" className="min-h-tap text-xs text-muted underline" onClick={() => setTable(!table)}>
          {table ? "Chart" : "Table"}
        </button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="text-left">Month</th>
              <th className="text-right">Earned</th>
              <th className="text-right">Received</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-line">
                <td>{d.month}</td>
                <td className="text-right">{formatMoney(d.earned)}</td>
                <td className="text-right">{formatMoney(d.received)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Earned vs Received by month">
            <line x1={pad.l} x2={W - pad.r} y1={base} y2={base} stroke="currentColor" strokeOpacity="0.25" />
            {data.map((d, i) => {
              const gx = pad.l + i * groupW + (groupW - (barW * 2 + 2)) / 2;
              return (
                <g key={d.month} onPointerEnter={() => setHover(d.month)} onPointerLeave={() => setHover(null)} onClick={() => setHover(hover === d.month ? null : d.month)}>
                  <rect x={pad.l + i * groupW} y={pad.t} width={groupW} height={H - pad.t} fill="transparent" />
                  {bar(gx, d.earned, EARNED)}
                  {bar(gx + barW + 2, d.received, RECEIVED)}
                  <text x={pad.l + i * groupW + groupW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.6">
                    {d.month}
                  </text>
                </g>
              );
            })}
          </svg>
          {hovered && (
            <div className="pointer-events-none absolute right-2 top-0 rounded-lg border border-line bg-bg px-2 py-1 text-xs shadow">
              <p className="font-semibold">{hovered.month}</p>
              <p>Earned {formatMoney(hovered.earned)}</p>
              <p>Received {formatMoney(hovered.received)}</p>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Earnings by program — donut with 2px surface gaps, legend with values, hover highlight. */
export function ProgramDonut({ data }: { data: Array<{ label: string; value: number }> }) {
  const [hover, setHover] = useState<string | null>(null);
  const rows = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const top = rows.slice(0, CATEGORICAL.length);
  const rest = rows.slice(CATEGORICAL.length).reduce((s, d) => s + d.value, 0);
  const slices = [...top.map((d, i) => ({ ...d, color: CATEGORICAL[i] as string })), ...(rest > 0 ? [{ label: "Other", value: rest, color: OTHER }] : [])];
  const total = slices.reduce((s, d) => s + d.value, 0);
  if (!total) return <p className="text-sm text-muted">No earnings yet.</p>;
  const R = 60;
  const r = 38;
  let a0 = -Math.PI / 2;
  const arc = (a1: number, a2: number) => {
    const large = a2 - a1 > Math.PI ? 1 : 0;
    const p = (rad: number, ang: number) => `${70 + rad * Math.cos(ang)},${70 + rad * Math.sin(ang)}`;
    return `M${p(R, a1)} A${R},${R} 0 ${large} 1 ${p(R, a2)} L${p(r, a2)} A${r},${r} 0 ${large} 0 ${p(r, a1)} Z`;
  };
  const shown = slices.find((s) => s.label === hover);
  return (
    <figure className="flex items-center gap-4">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Earnings by program" className="shrink-0">
        {slices.map((s) => {
          const a1 = a0;
          const a2 = a0 + (s.value / total) * Math.PI * 2;
          a0 = a2;
          const full = slices.length === 1;
          return full ? (
            <circle key={s.label} cx="70" cy="70" r={(R + r) / 2} fill="none" stroke={s.color} strokeWidth={R - r} />
          ) : (
            <path
              key={s.label}
              d={arc(a1, a2 - 0.0001)}
              fill={s.color}
              stroke="rgb(var(--card))"
              strokeWidth="2"
              opacity={hover && hover !== s.label ? 0.4 : 1}
              onPointerEnter={() => setHover(s.label)}
              onPointerLeave={() => setHover(null)}
            />
          );
        })}
        <text x="70" y="66" textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.6">
          {shown ? shown.label : "Earned"}
        </text>
        <text x="70" y="82" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">
          {formatMoney(shown ? shown.value : total)}
        </text>
      </svg>
      <Legend items={slices.map((s) => ({ label: s.label, color: s.color, value: `${formatMoney(s.value)} · ${Math.round((s.value / total) * 100)}%` }))} />
    </figure>
  );
}
