"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { SeatScore } from "./calibration";
import type { Subscription, User, VaultItem } from "./types";

export interface AppConfig {
  mode: "supabase" | "demo";
  fanout_enabled: boolean;
  agent_enabled: boolean;
  api_models: string[];
}

export const useConfig = () => useQuery({ queryKey: ["config"], queryFn: () => api<AppConfig>("/api/config"), staleTime: Infinity });
export const useVault = () => useQuery({ queryKey: ["vault"], queryFn: () => api<{ items: VaultItem[] }>("/api/vault") });
export const useMesh = () => useQuery({ queryKey: ["mesh"], queryFn: () => api<{ subscriptions: Subscription[] }>("/api/mesh"), staleTime: 60_000 });
export const useProfile = () => useQuery({ queryKey: ["profile"], queryFn: () => api<User | null>("/api/profile") });
export interface MemoryOverview {
  decisions: number;
  edges: number;
  judged: number;
  topics: Array<{ key: string; n: number }>;
  repos: Array<{ key: string; n: number }>;
  scores: SeatScore[];
}
export const useMemory = () => useQuery({ queryKey: ["memory"], queryFn: () => api<MemoryOverview>("/api/memory"), staleTime: 60_000 });
/** Seat scores keyed by card model, for the ask router (RSI). */
export const useSeatScores = () => {
  const m = useMemory().data;
  return m ? Object.fromEntries(m.scores.map((s) => [s.model, s])) : null;
};
