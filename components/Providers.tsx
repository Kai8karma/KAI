"use client";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { browserSupabase } from "@/lib/supabase";
import { KaiLogo } from "./Logo";
import { api, errMsg } from "@/lib/client";
import { queue } from "@/lib/offline";
import { usePrefs, useUi } from "@/lib/store";
import { Button, Field, Input } from "./ui";
import { InstallBanner } from "./InstallBanner";

function OfflineBadge() {
  const offline = useUi((s) => s.offline);
  if (!offline) return null;
  return <div className="bg-partial/15 px-4 py-1.5 text-center text-xs text-partial">Offline — showing cached Vault + Council history (read-only).</div>;
}

function Toasts() {
  const { toasts, dismiss } = useUi();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismiss(t.id)}
          className={`pointer-events-auto min-h-tap rounded-xl px-4 py-2 text-sm font-semibold shadow-lg ${t.tone === "ok" ? "bg-fg text-bg" : "bg-dissent text-white"}`}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}

/** Flush Council creates queued while offline, when the connection returns. */
function OfflineSync() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  useEffect(() => {
    const flush = async () => {
      if (!navigator.onLine) return;
      const items = await queue.all().catch(() => []);
      let n = 0;
      for (const { key, value } of items) {
        try {
          await api(value.path, { body: value.body });
          await queue.remove(key);
          n++;
        } catch {
          break; // still offline / server down — try again next time
        }
      }
      if (n) {
        toast(`Synced ${n} offline draft${n > 1 ? "s" : ""}`);
        void qc.invalidateQueries({ queryKey: ["council"] });
      }
    };
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [qc, toast]);
  return null;
}

function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // Dev chunk URLs are not content-hashed, so a caching SW would serve stale code. Remove it in dev.
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((e: unknown) => console.warn("SW registration failed", errMsg(e)));
  }, []);
  return null;
}

function Theme() {
  const theme = usePrefs((s) => s.theme);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  return null;
}

function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <KaiLogo size={40} />
      <p className="mt-3 text-sm text-muted">Ask once, vote, ship with proof. Sign in with a magic link.</p>
      {sent ? (
        <p className="mt-6 rounded-xl border border-brand/50 bg-brand/10 p-4 text-sm">Check your inbox and open the link on this device.</p>
      ) : (
        <form
          className="mt-6 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            const sb = browserSupabase();
            const { error } = (await sb?.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })) ?? { error: null };
            setBusy(false);
            if (error) setErr(error.message);
            else setSent(true);
          }}
        >
          <Field label="Email">
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {err && <p className="text-sm text-dissent">{err}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Sending…" : "Send magic link"}
          </Button>
        </form>
      )}
    </div>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const sb = browserSupabase();
  const isPublic = usePathname().startsWith("/p/");
  const [session, setSession] = useState<Session | null | undefined>(sb ? undefined : null);
  useEffect(() => {
    if (!sb) return;
    void sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  if (!sb) {
    return (
      <>
        <div className="bg-partial/15 px-4 py-1.5 text-center text-xs text-partial">Local demo mode — no Supabase keys. Data lives in .data/demo-db.json.</div>
        <OfflineBadge />
        {children}
      </>
    );
  }
  if (isPublic) return <>{children}</>;
  if (session === undefined) return null;
  if (!session) return <Login />;
  return (
    <>
      <OfflineBadge />
      {children}
    </>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <Theme />
      <ServiceWorker />
      <AuthGate>
        <OfflineSync />
        {children}
        <InstallBanner />
      </AuthGate>
      <Toasts />
    </QueryClientProvider>
  );
}
