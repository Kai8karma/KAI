// Pure money helpers. All arithmetic in integer cents ($155.90 + $33.15 must be exactly $189.05).

export const toCents = (n: number): number => Math.round(n * 100);
export const fromCents = (c: number): number => c / 100;

export function sum(values: ReadonlyArray<number | null | undefined>): number {
  return fromCents(values.reduce<number>((acc, v) => acc + toCents(v ?? 0), 0));
}

export function sub(a: number, b: number): number {
  return fromCents(toCents(a) - toCents(b));
}

/** Pending (Earned − Received). Never derived from a dashboard "Paid" label. */
export function outstanding(earned: number, received: number): number {
  return Math.max(0, sub(earned, received));
}

export function formatMoney(n: number | null): string {
  if (n === null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
}

/** Reinvest plan (master prompt): 50% Reinvest in Stack, 30% Save, 20% Cashout. Only Received money. */
export interface Split {
  reinvest: number;
  save: number;
  cashout: number;
}

export const DEFAULT_SPLIT: Split = { reinvest: 50, save: 30, cashout: 20 };

export function splitIsValid(s: Split): boolean {
  const vals = [s.reinvest, s.save, s.cashout];
  return vals.every((v) => Number.isInteger(v) && v >= 0 && v <= 100) && vals.reduce((a, b) => a + b, 0) === 100;
}

/** Remainder cents go to reinvest so parts always sum exactly. */
export function allocate(amount: number, s: Split): Split {
  const cents = toCents(amount);
  const save = Math.floor((cents * s.save) / 100);
  const cashout = Math.floor((cents * s.cashout) / 100);
  return { reinvest: fromCents(cents - save - cashout), save: fromCents(save), cashout: fromCents(cashout) };
}
