"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SPLIT, type Split } from "./money";

interface Toast {
  id: number;
  text: string;
  tone: "ok" | "err";
}

interface UiState {
  toasts: Toast[];
  offline: boolean;
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismiss: (id: number) => void;
  setOffline: (v: boolean) => void;
}

export const useUi = create<UiState>((set, get) => ({
  toasts: [],
  offline: false,
  toast: (text, tone = "ok") => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setOffline: (v) => {
    if (get().offline !== v) set({ offline: v });
  },
}));

interface PrefState {
  split: Split;
  setSplit: (s: Split) => void;
  theme: "dark" | "light";
  setTheme: (t: "dark" | "light") => void;
  hideClientStack: boolean;
  setHideClientStack: (v: boolean) => void;
  installDismissed: boolean;
  dismissInstall: () => void;
}

// Device-level prefs. The reinvest split is a personal plan, not ledger data.
export const usePrefs = create<PrefState>()(
  persist(
    (set) => ({
      split: DEFAULT_SPLIT,
      setSplit: (split) => set({ split }),
      theme: "dark",
      setTheme: (theme) => set({ theme }),
      hideClientStack: true,
      setHideClientStack: (hideClientStack) => set({ hideClientStack }),
      installDismissed: false,
      dismissInstall: () => set({ installDismissed: true }),
    }),
    { name: "kai-prefs" },
  ),
);
