"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { BLOCKER_SUGGESTIONS } from "@/lib/affiliates";
import { formatMoney } from "@/lib/money";
import { useUi } from "@/lib/store";
import type { Affiliate, AffiliatesResponse, AffiliateWithTotals } from "@/lib/types";
import { AffiliateTable, ReceivedValue } from "@/components/AffiliateTable";
import { MarkReceived } from "@/components/MarkReceived";
import { ProfileCard } from "@/components/ProfileCard";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading, PageHeader, Select, Sheet } from "@/components/ui";

type Draft = Omit<Affiliate, "id" | "created_at" | "received"> & { id?: string };
const BLANK: Draft = {
  program: "",
  platform: "",
  link: "",
  clicks: 0,
  signups: 0,
  referrals: null,
  revenue_attributed: null,
  earned: 0,
  pending: null,
  paid_in_dashboard: null,
  payout_method: null,
  threshold: null,
  next_payout: null,
  blocker: null,
  next_action: "",
  status: "Active",
};

export default function AffiliatesPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const q = useQuery({ queryKey: ["affiliates"], queryFn: () => api<AffiliatesResponse>("/api/affiliates") });
  const [editing, setEditing] = useState<Draft | null>(null);
  const [receiving, setReceiving] = useState<AffiliateWithTotals | null>(null);
  const save = useMutation({
    mutationFn: (d: Draft) => api<Affiliate>("/api/affiliates", { body: d }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["affiliates"] });
      void qc.invalidateQueries({ queryKey: ["earnings"] });
      setEditing(null);
      toast("Saved");
    },
  });
  const t = q.data?.totals;
  const queue = q.data?.programs.filter((p) => p.outstanding > 0 && p.status !== "Dismissed") ?? [];

  return (
    <>
      <PageHeader title="Affiliates" sub="Earned ≠ Received. The payouts screen is the source of truth." right={<Button onClick={() => setEditing(BLANK)}>+ Add</Button>} />
      <div className="space-y-4">
        <ProfileCard />
        {q.isLoading && <Loading />}
        <ErrorNote error={q.error} />
        {t && (
          <Card className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs uppercase text-muted">Total earned</p>
              <p className="font-mono text-2xl font-bold tnum text-fg/80">{formatMoney(t.earned)}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted">Total received</p>
              <p className="font-mono text-2xl font-bold tnum">{t.received > 0 ? <span className="text-received">{formatMoney(t.received)}</span> : <span className="text-muted">$0</span>}</p>
              {t.received === 0 && <p className="text-xs text-muted">Nothing disbursed yet</p>}
            </div>
          </Card>
        )}
        {q.data &&
          (q.data.programs.length === 0 ? (
            <Empty title="No programs yet" action={<Button onClick={() => setEditing(BLANK)}>Add a program</Button>} />
          ) : (
            <AffiliateTable
              programs={q.data.programs}
              onEdit={(a) => {
                const { received: _r, outstanding: _o, cashout_ready: _c, created_at: _d, ...rest } = a;
                void [_r, _o, _c, _d];
                setEditing(rest);
              }}
              onReceive={setReceiving}
            />
          ))}
        {queue.length > 0 && (
          <section className="space-y-2" aria-labelledby="cq">
            <h2 id="cq" className="font-bold">
              Cashout Queue
            </h2>
            {queue.map((p) => (
              <Card key={p.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {p.program} · {formatMoney(p.outstanding)}
                  </p>
                  <p className="text-xs text-partial">{p.blocker ?? (p.threshold === null ? "Need Payouts screenshot to confirm threshold" : "Ready to cash out")}</p>
                  <p className="text-xs text-muted">Received: <ReceivedValue n={p.received} /></p>
                </div>
              </Card>
            ))}
          </section>
        )}
      </div>
      {editing && <AffForm initial={editing} onClose={() => setEditing(null)} onSave={(d) => save.mutate(d)} busy={save.isPending} error={save.error} />}
      {receiving && <MarkReceived program={receiving} onClose={() => setReceiving(null)} />}
    </>
  );
}

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v));

function AffForm({ initial, onClose, onSave, busy, error }: { initial: Draft; onClose: () => void; onSave: (d: Draft) => void; busy: boolean; error: unknown }) {
  const [d, setD] = useState<Draft>(initial);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  return (
    <Sheet open onClose={onClose} title={initial.id ? `Edit ${initial.program}` : "Add program"}>
      <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), onSave(d))}>
        <p className="text-xs text-muted">Received isn’t editable here — use Mark Received (amount + date + method).</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Program">
            <Input required value={d.program} onChange={(e) => set("program", e.target.value)} />
          </Field>
          <Field label="Platform">
            <Input value={d.platform} onChange={(e) => set("platform", e.target.value)} placeholder="PartnerStack" />
          </Field>
        </div>
        <Field label="Your affiliate link">
          <Input type="url" value={d.link} onChange={(e) => set("link", e.target.value)} placeholder="https://" />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Clicks">
            <Input inputMode="numeric" value={d.clicks} onChange={(e) => set("clicks", Number(e.target.value) || 0)} />
          </Field>
          <Field label="Signups">
            <Input inputMode="numeric" value={d.signups} onChange={(e) => set("signups", Number(e.target.value) || 0)} />
          </Field>
          <Field label="Referrals">
            <Input inputMode="numeric" value={d.referrals ?? ""} onChange={(e) => set("referrals", num(e.target.value))} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Earned ($)">
            <Input inputMode="decimal" value={d.earned} onChange={(e) => set("earned", Number(e.target.value) || 0)} />
          </Field>
          <Field label="Dashboard “Paid” ($)" hint="Label only — not Received">
            <Input inputMode="decimal" value={d.paid_in_dashboard ?? ""} onChange={(e) => set("paid_in_dashboard", num(e.target.value))} />
          </Field>
          <Field label="Threshold ($)" hint="Blank = unknown">
            <Input inputMode="decimal" value={d.threshold ?? ""} onChange={(e) => set("threshold", num(e.target.value))} />
          </Field>
          <Field label="Next payout">
            <Input type="date" value={d.next_payout ?? ""} onChange={(e) => set("next_payout", e.target.value || null)} />
          </Field>
        </div>
        <Field label="Payout method">
          <Input value={d.payout_method ?? ""} onChange={(e) => set("payout_method", e.target.value || null)} placeholder="PayPal / Bank" />
        </Field>
        <Field label="Blocker" hint="Clear it once fixed — then Cashout Ready can count it.">
          <Input value={d.blocker ?? ""} onChange={(e) => set("blocker", e.target.value || null)} list="blockers" />
          <datalist id="blockers">
            {BLOCKER_SUGGESTIONS.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </Field>
        <Field label="Next action">
          <Input value={d.next_action} onChange={(e) => set("next_action", e.target.value)} />
        </Field>
        <Field label="Status">
          <Select value={d.status} onChange={(e) => set("status", e.target.value as Draft["status"])}>
            <option>Active</option>
            <option>Pending</option>
            <option>Dismissed</option>
          </Select>
        </Field>
        <ErrorNote error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          Save
        </Button>
      </form>
    </Sheet>
  );
}
