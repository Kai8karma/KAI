"use client";
import { useEffect, useState } from "react";
import { usePrefs } from "@/lib/store";
import { Button } from "./ui";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Add-to-Home-Screen banner: shows once, dismissible (07-MOBILE-PLAN). */
export function InstallBanner() {
  const { installDismissed, dismissInstall } = usePrefs();
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (installDismissed || (!evt && !ios) || window.location.pathname.startsWith("/p/")) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl border border-brand/40 bg-card p-3 shadow-xl md:bottom-4 md:left-auto md:right-4 md:w-96">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny local icon, no optimisation needed */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} className="rounded-xl" />
      <p className="flex-1 text-sm">{evt ? "Install KAI on this device." : "Install: tap Share, then “Add to Home Screen”."}</p>
      {evt && (
        <Button
          onClick={async () => {
            await evt.prompt();
            await evt.userChoice;
            dismissInstall();
          }}
        >
          Install
        </Button>
      )}
      <Button tone="ghost" onClick={dismissInstall} aria-label="Dismiss install banner">
        ✕
      </Button>
    </div>
  );
}
