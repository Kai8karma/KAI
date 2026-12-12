"use client";
import { browserSupabase } from "./supabase";
import { readCache } from "./offline";
import { parseNdjson } from "./sse";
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

/** POST that reads an NDJSON stream; onEvent gets each object as it arrives. Errors before the stream throw like api(). */
export async function apiStream<E>(path: string, body: unknown, onEvent: (e: E) => void): Promise<void> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const sb = browserSupabase();
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new ApiClientError("You're offline — changes need a connection.", "NETWORK", 0);
  }
  if (!res.ok || !res.body) {
    const e = (await res.json().catch(() => ({}))) as Partial<ApiError>;
    throw new ApiClientError(e.error ?? "Request failed", e.code ?? "ERROR", res.status);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const { items, rest } = parseNdjson<E>(buf + dec.decode(value, { stream: true }));
    buf = rest;
    items.forEach(onEvent);
  }
  if (buf.trim()) parseNdjson<E>(`${buf}\n`).items.forEach(onEvent);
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
