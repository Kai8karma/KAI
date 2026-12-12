import "server-only";

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { cost?: number };
}

/** One chat call through OpenRouter. The key stays server-side; cost (USD) comes from OpenRouter's usage accounting. */
export async function callOpenRouter(key: string, model: string, prompt: string, maxTokens?: number): Promise<{ text: string; cost: number }> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "KAI Council Mesh" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], usage: { include: true }, ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Rate limited" : res.status === 402 ? "OpenRouter credits exhausted" : `HTTP ${res.status}`);
  const json = (await res.json()) as OpenRouterResponse;
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty response");
  return { text, cost: typeof json.usage?.cost === "number" ? json.usage.cost : 0 };
}

export const errorText = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "Timed out (60s)" : e.message) : "Model call failed");
