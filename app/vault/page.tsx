"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { useVault } from "@/lib/hooks";
import { useUi } from "@/lib/store";
import { allTags, searchVault, VAULT_TYPES } from "@/lib/vault";
import type { VaultItem, VaultType } from "@/lib/types";
import { Badge, Button, Collapsible, CopyButton, Empty, ErrorNote, Field, Input, Loading, PageHeader, Select, Sheet, Textarea } from "@/components/ui";

type Draft = Pick<VaultItem, "type" | "title" | "content" | "tags" | "source_link" | "council_session_id" | "model_tag"> & { id?: string };
const BLANK: Draft = { type: "prompt", title: "", content: "", tags: [], source_link: null, council_session_id: null, model_tag: null };

export default function VaultPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const offline = useUi((s) => s.offline);
  const q = useVault();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [type, setType] = useState<VaultType | "all">("all");
  const [editing, setEditing] = useState<Draft | null>(null);
  const save = useMutation({
    mutationFn: (d: Draft) => api<VaultItem>("/api/vault", { body: d }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["vault"] });
      setEditing(null);
      toast("Saved to Vault");
    },
  });
  const items = q.data?.items ?? [];
  const shown = searchVault(items, query, tag).filter((i) => type === "all" || i.type === type);

  return (
    <>
      <PageHeader title="Vault" sub="Memory: context, briefs, prompts, pipelines, research. Never secrets." right={<Button disabled={offline} onClick={() => setEditing(BLANK)}>+ New</Button>} />
      <div className="space-y-3">
        <Input type="search" placeholder="Search vault…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search vault" />
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Collections">
          {[{ id: "all" as const, label: "All" }, ...VAULT_TYPES].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={type === t.id}
              onClick={() => setType(t.id)}
              className={`min-h-tap shrink-0 rounded-full border px-4 text-sm ${type === t.id ? "border-brand bg-brand/15 text-fg" : "border-line text-muted"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Filter by tag">
          {allTags(items).map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)} className={`min-h-tap rounded-full px-3 text-xs ${tag === t ? "bg-brand text-onbrand" : "bg-line text-muted"}`}>
              #{t}
            </button>
          ))}
        </div>
        {q.isLoading && <Loading />}
        <ErrorNote error={q.error} />
        {!q.isLoading && shown.length === 0 && <Empty title="Nothing here yet" action={<Button onClick={() => setEditing(BLANK)}>Add an item</Button>} />}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {shown.map((i) => (
            <article key={i.id} className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{i.title}</p>
                <Badge className="shrink-0 bg-line text-muted">{VAULT_TYPES.find((t) => t.id === i.type)?.label ?? i.type}</Badge>
              </div>
              <Collapsible text={i.content} />
              <div className="flex flex-wrap gap-1">
                {i.model_tag && <Badge className="bg-cyan/15 text-cyan">{i.model_tag}</Badge>}
                {i.tags.map((t) => (
                  <Badge key={t} className="bg-brand/10 text-brand">
                    #{t}
                  </Badge>
                ))}
              </div>
              <p className="flex flex-wrap items-center gap-x-4 text-xs text-muted">
                {i.source_link && (
                  <a href={i.source_link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-tap items-center truncate text-cyan">
                    source
                  </a>
                )}
                {i.council_session_id && (
                  <Link href={`/council?id=${i.council_session_id}`} className="inline-flex min-h-tap items-center text-cyan">
                    council session
                  </Link>
                )}
                <span>{new Date(i.created_at).toLocaleDateString()}</span>
              </p>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                <Button tone="ghost" disabled={offline} onClick={() => setEditing({ id: i.id, type: i.type, title: i.title, content: i.content, tags: i.tags, source_link: i.source_link, council_session_id: i.council_session_id, model_tag: i.model_tag })}>
                  Edit
                </Button>
                <CopyButton text={i.content} />
              </div>
            </article>
          ))}
        </div>
      </div>
      {editing && <VaultForm initial={editing} onClose={() => setEditing(null)} onSave={(d) => save.mutate(d)} busy={save.isPending} error={save.error} />}
    </>
  );
}

function VaultForm({ initial, onClose, onSave, busy, error }: { initial: Draft; onClose: () => void; onSave: (d: Draft) => void; busy: boolean; error: unknown }) {
  const [d, setD] = useState<Draft>(initial);
  const [tagText, setTagText] = useState(initial.tags.join(", "));
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit vault item" : "New vault item"}>
      <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), onSave({ ...d, tags: tagText.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) }))}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Collection">
            <Select value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as VaultType })}>
              {VAULT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Model tag">
            <Input value={d.model_tag ?? ""} onChange={(e) => setD({ ...d, model_tag: e.target.value || null })} placeholder="claude / gemini / all" />
          </Field>
        </div>
        <Field label="Title">
          <Input required value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </Field>
        <Field label="Content (markdown)" hint="Keys and secrets are rejected — they belong in .env.">
          <Textarea required rows={8} value={d.content} onChange={(e) => setD({ ...d, content: e.target.value })} />
        </Field>
        <Field label="Tags" hint="Comma-separated">
          <Input value={tagText} onChange={(e) => setTagText(e.target.value)} />
        </Field>
        <Field label="Source link">
          <Input type="url" value={d.source_link ?? ""} onChange={(e) => setD({ ...d, source_link: e.target.value || null })} placeholder="https://" />
        </Field>
        <ErrorNote error={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          Save
        </Button>
      </form>
    </Sheet>
  );
}
