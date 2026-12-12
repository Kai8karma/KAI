"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { formatMoney } from "@/lib/money";
import { useUi } from "@/lib/store";
import type { AffiliateWithTotals } from "@/lib/types";
import { Button, ErrorNote, Field, Input, Sheet } from "./ui";

/** The ONLY UI path that increases Received. Requires amount + method + date. */
export function MarkReceived({ program, onClose }: { program: AffiliateWithTotals; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(program.payout_method ?? "");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const n = Number(amount);

  return (
    <Sheet open onClose={onClose} title={`Mark Received — ${program.program}`}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api(`/api/affiliates/${program.id}/mark-received`, { body: { amount: n, method, date, note } });
            await Promise.all([qc.invalidateQueries({ queryKey: ["affiliates"] }), qc.invalidateQueries({ queryKey: ["earnings"] })]);
            toast("Marked Received");
            onClose();
          } catch (e2) {
            setErr(e2);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="rounded-xl border border-received/40 bg-received/10 p-3 text-sm">
          Only confirm money that is <b>in your bank / PayPal</b>. A dashboard “Paid” label is not Received. Pending:{" "}
          <b>{formatMoney(program.outstanding)}</b>
        </p>
        <Field label="Amount (USD)">
          <Input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        </Field>
        <Field label="Method">
          <Input required value={method} onChange={(e) => setMethod(e.target.value)} placeholder="PayPal / Bank / Wise" list="methods" />
          <datalist id="methods">
            <option value="PayPal" />
            <option value="Bank transfer" />
            <option value="Wise" />
            <option value="Payoneer" />
          </datalist>
        </Field>
        <Field label="Date received">
          <Input required type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote error={err} />
        <Button type="submit" tone="green" className="w-full" disabled={busy || !(n > 0) || !method.trim()}>
          Confirm {n > 0 ? formatMoney(n) : ""} received on {date}
        </Button>
      </form>
    </Sheet>
  );
}
