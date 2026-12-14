import "server-only";
import { parseSse, readChunk } from "./sse";

// Override for an OpenAI-compatible proxy or a local mock; defaults to OpenRouter.
const BASE = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";

export const errorText = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "Timed out" : e.message) : "Model call failed");

const httpError = (status: number) => new Error(status === 429 ? "Rate limited" : status === 402 ? "Credits exhausted" : `HTTP ${status}`);

/** Reads an OpenAI-style SSE body (OpenRouter, Groq, HF, Workers AI…). */
export async function readSseText(body: ReadableStream<Uint8Array>, onDelta: (t: string) => void): Promise<{ text: string; cost: number }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let text = "";
  let cost = 0;
  let finish: string | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parsed = parseSse(buf + dec.decode(value, { stream: true }));
    buf = parsed.rest;
    for (const d of parsed.data) {
      const c = readChunk(d);
      if (c.error) throw new Error(c.error);
      if (c.delta) {
        text += c.delta;
        onDelta(c.delta);
      }
      if (c.cost !== undefined) cost = c.cost;
      if (c.finish) finish = c.finish;
    }
  }
  text = text.trim();
  if (!text) throw new Error(finish === "length" ? "Ran out of tokens before answering" : "Empty response");
  return { text, cost };
}

/**
 * One chat call to any OpenAI-compatible endpoint. Streams when onDelta is given.
 * `extra` carries provider-only fields (OpenRouter: usage accounting, low reasoning effort).
 */
export async function openaiChat(o: { base: string; key: string; model: string; prompt: string; maxTokens?: number; onDelta?: (t: string) => void; extra?: Record<string, unknown>; timeoutMs?: number }): Promise<{ text: string; cost: number }> {
  const res = await fetch(`${o.base}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${o.key}`, "Content-Type": "application/json", "X-Title": "KAI Council Mesh" },
    body: JSON.stringify({ model: o.model, messages: [{ role: "user", content: o.prompt }], ...(o.onDelta ? { stream: true } : {}), ...(o.maxTokens ? { max_tokens: o.maxTokens } : {}), ...(o.extra ?? {}) }),
    signal: AbortSignal.timeout(o.timeoutMs ?? (o.onDelta ? 90_000 : 60_000)),
  });
  if (!res.ok || (o.onDelta && !res.body)) throw httpError(res.status);
  if (o.onDelta && res.body) return readSseText(res.body, o.onDelta);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string }; finish_reason?: string }>; usage?: { cost?: number } };
  const choice = json.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text) throw new Error(choice?.finish_reason === "length" ? "Ran out of tokens before answering" : "Empty response");
  return { text, cost: typeof json.usage?.cost === "number" ? json.usage.cost : 0 };
}

const OR_EXTRA = { usage: { include: true }, reasoning: { effort: "low", exclude: true } };

/** One chat call through OpenRouter. Cost (USD) comes from OpenRouter's usage accounting. */
export const callOpenRouter = (key: string, model: string, prompt: string, maxTokens?: number) => openaiChat({ base: BASE, key, model, prompt, maxTokens, extra: OR_EXTRA });

/** Streaming variant: onDelta gets each text piece as it arrives. */
export const callOpenRouterStream = (key: string, model: string, prompt: string, maxTokens: number | undefined, onDelta: (t: string) => void) => openaiChat({ base: BASE, key, model, prompt, maxTokens, onDelta, extra: OR_EXTRA });
