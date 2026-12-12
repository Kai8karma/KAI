"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "./client";
import type { Subscription, User, VaultItem } from "./types";

export interface AppConfig {
  mode: "supabase" | "demo";
  fanout_enabled: boolean;
  api_models: string[];
}

export const useConfig = () => useQuery({ queryKey: ["config"], queryFn: () => api<AppConfig>("/api/config"), staleTime: Infinity });
export const useVault = () => useQuery({ queryKey: ["vault"], queryFn: () => api<{ items: VaultItem[] }>("/api/vault") });
export const useMesh = () => useQuery({ queryKey: ["mesh"], queryFn: () => api<{ subscriptions: Subscription[] }>("/api/mesh"), staleTime: 60_000 });
export const useProfile = () => useQuery({ queryKey: ["profile"], queryFn: () => api<User | null>("/api/profile") });
