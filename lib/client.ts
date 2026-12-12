"use client";
import { browserSupabase } from "./supabase";
import { readCache } from "./offline";
import { useUi } from "./store";
import type { ApiError } from "./types";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// Read-only offline cache: Vault + Council history (spec hard rule 10).
const CACHEABLE = /^\/api\/(vault|council)(\/[0-9a-f-]{36})?$/;

export async function api<T>(path: string, init?: { method?: "GET" | "POST" | "DELETE"; body?: unknown }): Promise<T> {
  const method = init?.method ?? (init?.body === undefined ? "GET" : "POST");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const sb = browserSupabase();
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const cacheable = method === "GET" && CACHEABLE.test(path);
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: init?.body === undefined ? undefined : JSON.stringify(init.body), cache: "no-store" });
  } catch {
    if (cacheable) {
      const hit = await readCache.get<T>(path).catch(() => undefined);
      if (hit !== undefined) {
        useUi.getState().setOffline(true);
        return hit;
      }
    }
    throw new ApiClientError(method === "GET" ? "You're offline and this isn't cached yet." : "You're offline — changes need a connection.", "NETWORK", 0);
  }
  const json = (await res.json().catch(() => ({ error: "Bad response", code: "BAD_RESPONSE" }))) as T | ApiError;
  if (!res.ok) {
    const e = json as ApiError;
    throw new ApiClientError(e.error ?? "Request failed", e.code ?? "ERROR", res.status);
  }
  useUi.getState().setOffline(false);
  if (cacheable) void readCache.set(path, json).catch(() => undefined);
  return json as T;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function download(name: string, text: string, type = "text/csv"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
