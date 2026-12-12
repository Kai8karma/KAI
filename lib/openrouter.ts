import "server-only";

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string; reasoning?: string }; finish_reason?: string }>;
  usage?: { cost?: number };
}

/** One chat call through OpenRouter. The key stays server-side; cost (USD) comes from OpenRouter's usage accounting. */
export async function callOpenRouter(key: string, model: string, prompt: string, maxTokens?: number): Promise<{ text: string; cost: number }> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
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
