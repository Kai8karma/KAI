import "server-only";
import type { SeatKey } from "./council";
import { ai } from "./embed";
import { errorText, openaiChat, readSseText, callOpenRouter, callOpenRouterStream } from "./openrouter";
import { availableProviders, modelFor, servedLabel, shouldFallback, WORKERS_AI_SEAT, WORKERS_AI_SYNTH, type Provider } from "./providers";

export interface LlmResult {
  text: string;
  cost: number;
  provider: "openrouter" | Provider["id"];
  model: string;
  /** "OpenRouter" when the requested model answered; "Groq · llama…" etc. when a free fallback did. */
  label: string;
  fallback: boolean;
  tried: string[]; // "provider: error" for every attempt that failed
}

const env = () => process.env as Record<string, string | undefined>;
const discovered = new Map<string, string[]>(); // per isolate: provider id → live model ids

async function discover(p: Provider): Promise<string[] | null> {
  if (p.models.length || !p.base || !p.keyEnv) return null;
  const hit = discovered.get(p.id);
  if (hit) return hit;
  try {
    const res = await fetch(`${p.base}/models`, { headers: { Authorization: `Bearer ${env()[p.keyEnv]}` }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const ids = ((await res.json()) as { data?: Array<{ id?: string }> }).data?.flatMap((m) => (m.id ? [m.id.replace(/^models\//, "")] : [])) ?? [];
    discovered.set(p.id, ids);
    return ids;
  } catch {
    return null;
  }
}

async function workersAiChat(model: string, prompt: string, maxTokens: number | undefined, onDelta?: (t: string) => void): Promise<{ text: string; cost: number }> {
  const binding = await ai();
  if (!binding) throw new Error("Workers AI is not available here");
  const out = await binding.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens ?? 1200, ...(onDelta ? { stream: true } : {}) });
  if (onDelta && out instanceof ReadableStream) return readSseText(out as ReadableStream<Uint8Array>, onDelta);
  const j = out as { response?: string; choices?: Array<{ message?: { content?: string } }> };
  const text = (j.choices?.[0]?.message?.content ?? j.response ?? "").trim();
  if (!text) throw new Error("Empty response");
  onDelta?.(text);
  return { text, cost: 0 };
}

/** Is any model reachable? OpenRouter key, any free provider key, or Workers AI on Cloudflare. */
export async function llmAvailable(): Promise<{ any: boolean; openrouter: boolean; free: string[] }> {
  const free = availableProviders(env(), Boolean(await ai())).map((p) => p.label);
  const openrouter = Boolean(env().OPENROUTER_API_KEY);
  return { any: openrouter || free.length > 0, openrouter, free };
}

/**
 * Ask OpenRouter for the requested model first; on credits/limits/outages/timeouts, walk the free providers
 * (keyed ones you've set, then Workers AI). onAttempt fires before each try so a live UI can reset its text.
 */
export async function llmChat(o: {
  prompt: string;
  maxTokens?: number;
  openrouterModel?: string; // the paid/free OpenRouter model for this seat or role
  seat?: SeatKey; // picks a diverse Workers AI model; omitted = synthesizer/digest model
  seatIndex?: number;
  onDelta?: (t: string) => void;
  onAttempt?: (label: string) => void;
}): Promise<LlmResult> {
  const tried: string[] = [];
  const key = env().OPENROUTER_API_KEY;
  if (key && o.openrouterModel) {
    o.onAttempt?.(`OpenRouter · ${o.openrouterModel}`);
    try {
      const r = o.onDelta ? await callOpenRouterStream(key, o.openrouterModel, o.prompt, o.maxTokens, o.onDelta) : await callOpenRouter(key, o.openrouterModel, o.prompt, o.maxTokens);
      return { ...r, provider: "openrouter", model: o.openrouterModel, label: "OpenRouter", fallback: false, tried };
    } catch (e) {
      const msg = errorText(e);
      tried.push(`OpenRouter: ${msg}`);
      if (!shouldFallback(msg)) throw e;
    }
  }
  const providers = availableProviders(env(), Boolean(await ai()));
  for (const p of providers) {
    const model = p.id === "workers_ai" ? (o.seat ? WORKERS_AI_SEAT[o.seat] : WORKERS_AI_SYNTH) : modelFor(p, o.seatIndex ?? 0, env(), await discover(p));
    if (!model) {
      tried.push(`${p.label}: no chat model found`);
      continue;
    }
    const label = servedLabel(p, model);
    o.onAttempt?.(label);
    try {
      const r = p.id === "workers_ai" ? await workersAiChat(model, o.prompt, o.maxTokens, o.onDelta) : await openaiChat({ base: p.base as string, key: env()[p.keyEnv as string] as string, model, prompt: o.prompt, maxTokens: o.maxTokens, onDelta: o.onDelta, timeoutMs: 30_000 }); // a slow free host must not hold the seat
      return { ...r, cost: 0, provider: p.id, model, label, fallback: true, tried };
    } catch (e) {
      tried.push(`${p.label}: ${errorText(e)}`);
    }
  }
  throw new Error(tried.length ? `No model answered — ${tried.join("; ")}` : "No model available: add OPENROUTER_API_KEY or a free provider key, or deploy on Cloudflare (Workers AI).");
}
