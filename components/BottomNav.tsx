"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { browserSupabase } from "@/lib/supabase";
import { readCache } from "@/lib/offline";
import { usePrefs, useUi } from "@/lib/store";
import { KaiLogo } from "./Logo";

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const TABS = [
  { href: "/council", label: "Council", icon: <><circle cx="12" cy="5" r="2" {...P} /><circle cx="5" cy="17" r="2" {...P} /><circle cx="19" cy="17" r="2" {...P} /><path d="M12 7v4m0 0-5.5 4.5M12 11l5.5 4.5" {...P} /></> },
  { href: "/mesh", label: "Mesh", icon: <><rect x="3" y="3" width="7" height="7" rx="2" {...P} /><rect x="14" y="3" width="7" height="7" rx="2" {...P} /><rect x="3" y="14" width="7" height="7" rx="2" {...P} /><rect x="14" y="14" width="7" height="7" rx="2" {...P} /></> },
  { href: "/affiliates", label: "Affiliates", icon: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" {...P} /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" {...P} /></> },
  { href: "/earnings", label: "Earnings", icon: <path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" {...P} /> },
  { href: "/vault", label: "Vault", icon: <><rect x="3" y="4" width="18" height="16" rx="3" {...P} /><circle cx="12" cy="12" r="3" {...P} /><path d="M12 9V7m0 10v-2" {...P} /></> },
  { href: "/news", label: "News", icon: <><rect x="3" y="4" width="14" height="16" rx="2" {...P} /><path d="M17 8h3v10a2 2 0 0 1-2 2H6M7 8h6M7 12h6M7 16h3" {...P} /></> },
  { href: "/pipelines", label: "Pipelines", icon: <><circle cx="5" cy="12" r="2" {...P} /><circle cx="19" cy="12" r="2" {...P} /><rect x="9" y="9" width="6" height="6" rx="1.5" {...P} /><path d="M7 12h2m6 0h2" {...P} /></> },
] as const;

export function BottomNav() {
  const path = usePathname();
  const { theme, setTheme } = usePrefs();
  const offline = useUi((s) => s.offline);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  const sb = browserSupabase();
  if (path.startsWith("/p/")) return null; // public profile page has no app chrome

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line p-4 md:flex">
        <Link href="/council" className="mb-6 px-2" aria-label="KAI home">
          <KaiLogo />
        </Link>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active(t.href) ? "page" : undefined}
              className={`flex min-h-tap items-center gap-3 rounded-xl px-3 text-sm font-medium ${active(t.href) ? "bg-card text-fg" : "text-muted hover:bg-line/60"}`}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                {t.icon}
              </svg>
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          {offline && <p className="px-3 text-xs text-partial">Offline — read-only</p>}
          <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="min-h-tap rounded-xl px-3 text-left text-sm text-muted hover:bg-line/60">
            {theme === "dark" ? "☀ Light mode" : "☾ Dark mode"}
          </button>
          {sb && (
            <button
              type="button"
              onClick={async () => {
                await readCache.clear().catch(() => undefined);
                await sb.auth.signOut();
              }}
              className="min-h-tap rounded-xl px-3 text-left text-sm text-muted hover:bg-line/60"
            >
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Mobile: frosted iOS tab bar, 64px + safe area. Active = full ink + short underline (v0.2: white, was purple). */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-line bg-card/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active(t.href) ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium ${active(t.href) ? "text-fg" : "text-muted"}`}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              {t.icon}
            </svg>
            {t.label}
            {active(t.href) && <span className="absolute bottom-1.5 h-0.5 w-6 rounded-full bg-brand" aria-hidden="true" />}
          </Link>
        ))}
      </nav>
    </>
  );
}
