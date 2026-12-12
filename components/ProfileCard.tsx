"use client";
import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { useProfile } from "@/lib/hooks";
import { useUi } from "@/lib/store";
import type { ProfileLink, User } from "@/lib/types";
import { Button, Card, CopyButton, ErrorNote, Field, Input, Sheet, Textarea } from "./ui";

/** Resize an uploaded photo to ≤256px JPEG data URL (stored in the DB — no external image links). */
async function toDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function ProfileCard() {
  const q = useProfile();
  const [edit, setEdit] = useState(false);
  const p = q.data;
  const url = p?.username && typeof window !== "undefined" ? `${window.location.origin}/p/${p.username}` : null;
  return (
    <Card className="flex items-center gap-3">
      {p?.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL from the user's own upload
        <img src={p.photo} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand/20 text-xl font-bold text-brand">{(p?.display_name || "K").charAt(0)}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{p?.display_name || "Your profile"}</p>
        <p className="truncate text-xs text-muted">{p?.bio || "Partnership profile"}</p>
        {url && (
          <p className="truncate text-xs">
            {p?.profile_public ? (
              <Link href={`/p/${p.username}`} className="inline-flex min-h-tap items-center text-cyan">
                /p/{p.username}
              </Link>
            ) : (
              <span className="text-muted">/p/{p?.username} · private</span>
            )}
          </p>
        )}
      </div>
      <Button tone="ghost" onClick={() => setEdit(true)}>
        Edit
      </Button>
      {edit && p !== undefined && <ProfileForm initial={p} onClose={() => setEdit(false)} publicUrl={url} />}
    </Card>
  );
}

function ProfileForm({ initial, onClose, publicUrl }: { initial: User | null; onClose: () => void; publicUrl: string | null }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [name, setName] = useState(initial?.display_name ?? "");
  const [username, setUsername] = useState(initial?.username ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [links, setLinks] = useState<ProfileLink[]>(initial?.links ?? []);
  const [photo, setPhoto] = useState<string | null>(initial?.photo ?? null);
  const [pub, setPub] = useState(initial?.profile_public ?? false);
  const [budget, setBudget] = useState(initial?.ai_budget ?? 200);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Sheet open onClose={onClose} title="Partnership profile">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api("/api/profile", { body: { display_name: name, username: username || null, bio, links: links.filter((l) => l.label && l.url), photo, profile_public: pub, ai_budget: budget } });
            await qc.invalidateQueries({ queryKey: ["profile"] });
            await qc.invalidateQueries({ queryKey: ["mesh"] });
            toast("Profile saved");
            onClose();
          } catch (e2) {
            setErr(e2);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Username" hint="Public link: /p/username">
          <Input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} pattern="[a-z0-9_-]{2,32}" />
        </Field>
        <Field label="Bio">
          <Textarea rows={2} className="min-h-[64px]" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} />
        </Field>
        <Field label="Photo" hint="Stored in your DB, resized to 256px.">
          <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => e.target.files?.[0] && setPhoto(await toDataUrl(e.target.files[0]))} />
        </Field>
        {photo && (
          <Button tone="ghost" onClick={() => setPhoto(null)}>
            Remove photo
          </Button>
        )}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Links</legend>
          {links.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_2fr_auto] gap-2">
              <Input placeholder="Label" value={l.label} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label="Link label" />
              <Input type="url" placeholder="https://" value={l.url} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} aria-label="Link URL" />
              <Button tone="ghost" onClick={() => setLinks(links.filter((_, j) => j !== i))} aria-label="Remove link">
                ✕
              </Button>
            </div>
          ))}
          <Button tone="ghost" className="w-full" disabled={links.length >= 10} onClick={() => setLinks([...links, { label: "", url: "" }])}>
            + Add link
          </Button>
        </fieldset>
        <Field label="AI budget / month (USD)">
          <Input inputMode="decimal" value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} />
        </Field>
        <label className="flex min-h-tap items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={pub} onChange={(e) => setPub(e.target.checked)} />
          Public profile (shows name, bio, links, program links — never earnings)
        </label>
        {publicUrl && pub && <CopyButton text={publicUrl} label="Copy public link" className="w-full" />}
        <ErrorNote error={err} />
        <Button type="submit" className="w-full" disabled={busy}>
          Save profile
        </Button>
      </form>
    </Sheet>
  );
}
