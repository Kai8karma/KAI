"use client";
import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import { KaiLogo } from "@/components/Logo";
import type { PublicProfile } from "@/app/api/public/[username]/route";

async function load(username: string): Promise<PublicProfile | null> {
  const r = await fetch(`/api/public/${encodeURIComponent(username)}`);
  return r.ok ? ((await r.json()) as PublicProfile) : null;
}

/** Public partnership page. Shows name, bio, links, photo, program links — never earnings. */
export default function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const q = useQuery({ queryKey: ["public", username], queryFn: () => load(username) });
  const p = q.data;
  return (
    <div className="mx-auto max-w-md space-y-6 py-8">
      {q.isLoading && <p className="text-center text-sm text-muted">Loading…</p>}
      {!q.isLoading && !p && <p className="text-center text-muted">This profile isn’t public.</p>}
      {p && (
        <>
          <div className="text-center">
            {p.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- data: URL stored in the DB
              <img src={p.photo} alt="" className="mx-auto h-24 w-24 rounded-full object-cover" />
            ) : (
              <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-brand/20 text-3xl font-bold text-brand">{p.display_name.charAt(0)}</span>
            )}
            <h1 className="mt-3 text-2xl">{p.display_name}</h1>
            <p className="text-sm text-muted">@{p.username}</p>
            {p.bio && <p className="mt-2 text-sm">{p.bio}</p>}
          </div>
          <div className="space-y-2">
            {p.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-h-tap items-center justify-center rounded-card border border-line bg-card font-semibold">
                {l.label}
              </a>
            ))}
          </div>
          {p.programs.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-center text-xs font-semibold uppercase tracking-wide text-muted">Tools I use & recommend</h2>
              {p.programs.map((x) => (
                <a key={x.program} href={x.link} target="_blank" rel="noopener noreferrer sponsored" className="flex min-h-tap items-center justify-between rounded-card border border-brand/40 bg-brand/10 px-4 font-semibold">
                  {x.program}
                  <span className="text-xs text-muted">affiliate link</span>
                </a>
              ))}
            </section>
          )}
        </>
      )}
      <p className="flex justify-center pt-6 opacity-70">
        <KaiLogo size={20} />
      </p>
    </div>
  );
}
