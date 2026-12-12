import "server-only";
import { parseSse, readChunk } from "./sse";

// Override for an OpenAI-compatible proxy or a local mock; defaults to OpenRouter.
const BASE = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string; reasoning?: string }; finish_reason?: string }>;
  usage?: { cost?: number };
}

/** One chat call through OpenRouter. The key stays server-side; cost (USD) comes from OpenRouter's usage accounting. */
export async function callOpenRouter(key: string, model: string, prompt: string, maxTokens?: number): Promise<{ text: string; cost: number }> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "KAI Council Mesh" },
    // Reasoning models: low effort so thinking does not eat the whole output budget; models without reasoning ignore it.
    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], usage: { include: true }, reasoning: { effort: "low", exclude: true }, ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Rate limited" : res.status === 402 ? "OpenRouter credits exhausted" : `HTTP ${res.status}`);
  const json = (await res.json()) as OpenRouterResponse;
  const choice = json.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text) throw new Error(choice?.finish_reason === "length" ? "Ran out of tokens before answering" : "Empty response");
  return { text, cost: typeof json.usage?.cost === "number" ? json.usage.cost : 0 };
}

export const errorText = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "Timed out (60s)" : e.message) : "Model call failed");

/** Streaming variant: calls onDelta with each text piece as it arrives. Same result shape as callOpenRouter. */
export async function callOpenRouterStream(key: string, model: string, prompt: string, maxTokens: number | undefined, onDelta: (text: string) => void): Promise<{ text: string; cost: number }> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "KAI Council Mesh" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], stream: true, usage: { include: true }, reasoning: { effort: "low", exclude: true }, ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok || !res.body) throw new Error(res.status === 429 ? "Rate limited" : res.status === 402 ? "OpenRouter credits exhausted" : `HTTP ${res.status}`);
  const reader = res.body.getReader();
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
