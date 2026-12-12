"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, download } from "@/lib/client";
import { formatMoney } from "@/lib/money";
import { formatCurrency, formatTotals, IMAGE_CAPABILITIES, PLAN_DEFAULTS, PLAN_OPTIONS, toCsv, type Duplicate, type MeshTotals } from "@/lib/mesh";
import { usePrefs, useUi } from "@/lib/store";
import type { Subscription } from "@/lib/types";
import { Button, Card, Empty, ErrorNote, Field, Input, Loading, PageHeader, Select, Sheet, Textarea } from "@/components/ui";

type Row = Subscription & { uses: number; roi: string };
interface MeshResponse {
  subscriptions: Row[];
  totals: MeshTotals;
  duplicates: Duplicate[];
}
type Draft = Omit<Subscription, "id" | "created_at"> & { id?: string };

const BLANK: Draft = { name: "", type: "AI", cost_monthly: 0, currency: "USD", plan: "", model: "", image_capability: "none", thinking_images: false, ads: false, deep_research: false, status: "Active", value_score: 3, duplicate_of: null, last_used: null, jobs: "", client_pays: false, notes: "" };
const STATUS: Record<Subscription["status"], string> = { Active: "bg-agree", Trial: "bg-partial", Cancelled: "bg-dissent" };

export default function MeshPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { hideClientStack, setHideClientStack } = usePrefs();
  const q = useQuery({ queryKey: ["mesh"], queryFn: () => api<MeshResponse>("/api/mesh") });
  const [editing, setEditing] = useState<Draft | null>(null);
  const done = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ["mesh"] });
    setEditing(null);
    toast(msg);
  };
  const save = useMutation({ mutationFn: (d: Draft) => api("/api/mesh", { body: d }), onSuccess: () => done("Saved") });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/mesh/${id}`, { method: "DELETE" }), onSuccess: () => done("Deleted"), onError: (e) => toast(e.message, "err") });

  const d = q.data;
  const names = new Map(d?.subscriptions.map((s) => [s.id, s.name]));
  const rows = (d?.subscriptions ?? []).filter((s) => !(hideClientStack && s.client_pays));
  const pct = d ? Math.min(100, (d.totals.ai_total / Math.max(1, d.totals.budget)) * 100) : 0;

  return (
    <>
      <PageHeader title="Mesh" sub="Every subscription. What it costs, what it ships." right={<Button onClick={() => setEditing(BLANK)}>+ Add</Button>} />
      {q.isLoading && <Loading />}
      <ErrorNote error={q.error} />
      {d && (
        <div className="space-y-4">
          <Card>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">AI-only monthly</p>
            <p className="mt-1 font-mono text-[26px] font-bold tnum">{d.totals.ai_total_label}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="AI budget used">
              <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">
              of {formatMoney(d.totals.budget)} AI budget (USD only) · {formatMoney(d.totals.budget_left)} left · all your subs {d.totals.my_total_label}. Currencies are never converted.
            </p>
            <label className="mt-3 flex min-h-tap items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={hideClientStack} onChange={(e) => setHideClientStack(e.target.checked)} />
              Client pays for their stack {Object.keys(d.totals.client_totals).length > 0 && <span className="text-muted">(hiding {formatTotals(d.totals.client_totals)})</span>}
            </label>
          </Card>

          {d.duplicates.map((x) => (
            <Card key={`${x.a}-${x.b}`} className="border-partial/50">
              <p className="font-semibold text-partial">Duplicate: {x.a} ↔ {x.b}</p>
              <p className="text-sm text-muted">{x.reason}. Consider cancelling one — nothing is cancelled automatically.</p>
            </Card>
          ))}

          <div className="flex justify-end">
            <Button tone="ghost" onClick={() => download("kai-mesh.csv", toCsv(d.subscriptions))}>
              Export CSV
            </Button>
          </div>

          {rows.length === 0 ? (
            <Empty title="No subscriptions yet" action={<Button onClick={() => setEditing(BLANK)}>Add your first</Button>} />
          ) : (
            <>
              {/* Mobile: cards */}
              <div className="grid grid-cols-1 gap-2 md:hidden">
                {rows.map((s) => (
                  <button key={s.id} type="button" onClick={() => setEditing(s)} className="min-w-0 rounded-card border border-line bg-card p-4 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS[s.status]}`} aria-label={s.status} />
                        <span className="truncate">{s.name}</span>
                      </span>
                      <span className="font-bold">{formatCurrency(s.cost_monthly, s.currency)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {[s.plan, s.model].filter(Boolean).join(" · ") || s.type} · {s.status} · value {s.value_score}/5 · {s.roi}
                      {s.last_used ? ` · used ${s.last_used}` : ""}
                      {s.duplicate_of ? ` · dup of ${names.get(s.duplicate_of) ?? "?"}` : ""}
                      {s.client_pays ? " · client pays" : ""}
                    </p>
                  </button>
                ))}
              </div>
              {/* Desktop: table */}
              <div className="hidden overflow-hidden rounded-card border border-line md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-card text-xs uppercase text-muted">
                    <tr>
                      {["Name", "Plan / model", "Cost/mo", "Status", "Last used", "Value", "Duplicate of", "ROI", ""].map((h) => (
                        <th key={h} className="px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s) => (
                      <tr key={s.id} className="border-t border-line">
                        <td className="px-3 py-2 font-semibold">{s.name}</td>
                        <td className="px-3 py-2">{[s.plan, s.model].filter(Boolean).join(" · ") || s.type}</td>
                        <td className="px-3 py-2">{formatCurrency(s.cost_monthly, s.currency)}</td>
                        <td className="px-3 py-2">
                          <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${STATUS[s.status]}`} />
                          {s.status}
                        </td>
                        <td className="px-3 py-2">{s.last_used ?? "—"}</td>
                        <td className="px-3 py-2">{s.value_score}/5</td>
                        <td className="px-3 py-2">{s.duplicate_of ? names.get(s.duplicate_of) : "—"}</td>
                        <td className="px-3 py-2 text-muted">{s.roi}</td>
                        <td className="px-3 py-2">
                          <Button tone="ghost" onClick={() => setEditing(s)}>
                            Edit
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
      {editing && (
        <SubForm
          initial={editing}
          others={(d?.subscriptions ?? []).filter((s) => s.id !== editing.id)}
          onClose={() => setEditing(null)}
          onSave={(x) => save.mutate(x)}
          onDelete={editing.id ? () => window.confirm(`Delete ${editing.name}? This removes it from the Mesh.`) && del.mutate(editing.id as string) : undefined}
          busy={save.isPending || del.isPending}
          error={save.error}
        />
      )}
    </>
  );
}

function SubForm({ initial, others, onClose, onSave, onDelete, busy, error }: { initial: Draft; others: Subscription[]; onClose: () => void; onSave: (d: Draft) => void; onDelete?: () => void; busy: boolean; error: unknown }) {
  const [d, setD] = useState<Draft>(initial);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  return (
    <Sheet open onClose={onClose} title={initial.id ? `Edit ${initial.name}` : "Add subscription"}>
      <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), onSave(d))}>
        <Field label="Name">
          <Input required value={d.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Type">
            <Select value={d.type} onChange={(e) => set("type", e.target.value as Draft["type"])}>
              <option>AI</option>
              <option>Tool</option>
              <option>Infra</option>
            </Select>
          </Field>
          <Field label="Plan" hint="Pick or type any plan.">
            <Input
              list="plan-options"
              value={d.plan}
              onChange={(e) => {
                const plan = e.target.value;
                // ChatGPT reference defaults prefill only when the row is still blank — always editable after.
                const ref = /chatgpt|openai/i.test(d.name) && !initial.id ? PLAN_DEFAULTS[plan] : undefined;
                setD({ ...d, plan, ...(ref ?? {}) });
              }}
            />
            <datalist id="plan-options">
              {PLAN_OPTIONS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>
          <Field label="Model">
            <Input value={d.model} placeholder="e.g. GPT-6 Luna" onChange={(e) => set("model", e.target.value)} />
          </Field>
          <Field label="Cost / mo">
            <Input inputMode="decimal" value={d.cost_monthly} onChange={(e) => set("cost_monthly", Number(e.target.value) || 0)} />
          </Field>
          <Field label="Currency" hint="Any code. Never converted.">
            <Input value={d.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
          </Field>
          <Field label="Status">
            <Select value={d.status} onChange={(e) => set("status", e.target.value as Draft["status"])}>
              <option>Active</option>
              <option>Trial</option>
              <option>Cancelled</option>
            </Select>
          </Field>
          <Field label="Value score">
            <Select value={d.value_score} onChange={(e) => set("value_score", Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Last used">
            <Input type="date" value={d.last_used ?? ""} onChange={(e) => set("last_used", e.target.value || null)} />
          </Field>
          <Field label="Duplicate of">
            <Select value={d.duplicate_of ?? ""} onChange={(e) => set("duplicate_of", e.target.value || null)}>
              <option value="">—</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset className="space-y-1 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-medium">Capabilities (drive the image router)</legend>
          <Field label="Images">
            <Select value={d.image_capability} onChange={(e) => set("image_capability", e.target.value as Draft["image_capability"])}>
              {IMAGE_CAPABILITIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </Field>
          {(
            [
              ["thinking_images", "Thinking images"],
              ["deep_research", "Deep research"],
              ["ads", "Shows ads"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex min-h-tap items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={d[k]} onChange={(e) => set(k, e.target.checked)} />
              {label}
            </label>
          ))}
        </fieldset>
        <Field label="Jobs" hint="Comma-separated. Two subs with the same job get flagged.">
          <Input value={d.jobs} onChange={(e) => set("jobs", e.target.value)} />
        </Field>
        <label className="flex min-h-tap items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={d.client_pays} onChange={(e) => set("client_pays", e.target.checked)} />
          Client pays for this (VPS, domains, outbound, Clay…)
        </label>
        <Field label="Notes">
          <Textarea rows={2} className="min-h-[64px]" value={d.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          Save
        </Button>
        {onDelete && (
          <Button tone="ghost" className="w-full text-dissent" disabled={busy} onClick={onDelete}>
            Delete
          </Button>
        )}
      </form>
    </Sheet>
  );
}

