// Free LLM fallbacks. When OpenRouter is out of credits, rate-limited or down, a council keeps going on free
// providers: any you've added a key for, then Cloudflare Workers AI (free daily allowance, no key).
// Pure + isomorphic: provider list, model choice, fallback decisions. Network code is in lib/llm.ts.
import type { SeatKey } from "./council";

export type ProviderId = "groq" | "cerebras" | "gemini" | "sambanova" | "huggingface" | "nvidia" | "mistral" | "workers_ai";

export interface Provider {
  id: ProviderId;
  label: string;
  /** OpenAI-compatible base URL (chat/completions + models). Workers AI uses the AI binding instead. */
  base?: string;
  keyEnv?: string;
  signup: string;
  /** Verified model ids (2026-12-14), best first. Empty → pick from the provider's live /models list. */
  models: string[];
}

/** Order = fallback order. Workers AI is last: always there on Cloudflare, smallest daily allowance. */
export const PROVIDERS: Provider[] = [
  { id: "groq", label: "Groq", base: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", signup: "https://console.groq.com/keys", models: [] },
  { id: "cerebras", label: "Cerebras", base: "https://api.cerebras.ai/v1", keyEnv: "CEREBRAS_API_KEY", signup: "https://cloud.cerebras.ai", models: [] },
  { id: "gemini", label: "Google AI Studio", base: "https://generativelanguage.googleapis.com/v1beta/openai", keyEnv: "GEMINI_API_KEY", signup: "https://aistudio.google.com/apikey", models: [] },
  { id: "sambanova", label: "SambaNova", base: "https://api.sambanova.ai/v1", keyEnv: "SAMBANOVA_API_KEY", signup: "https://cloud.sambanova.ai", models: ["gpt-oss-120b", "GLM-5.3", "gemma-4-31B-it"] },
  { id: "huggingface", label: "Hugging Face", base: "https://router.huggingface.co/v1", keyEnv: "HF_TOKEN", signup: "https://huggingface.co/settings/tokens", models: ["openai/gpt-oss-120b", "deepseek-ai/DeepSeek-V4.1-Flash", "Qwen/Qwen3.8-27B", "google/gemma-4-31B-it", "zai-org/GLM-5.3"] },
  { id: "nvidia", label: "NVIDIA NIM", base: "https://integrate.api.nvidia.com/v1", keyEnv: "NVIDIA_API_KEY", signup: "https://build.nvidia.com", models: ["mistralai/mistral-large-4-1t-a52b", "moonshotai/kimi-k3.1-pro", "z-ai/glm-5.3-flash"] },
  { id: "mistral", label: "Mistral", base: "https://api.mistral.ai/v1", keyEnv: "MISTRAL_API_KEY", signup: "https://console.mistral.ai/api-keys", models: [] },
  { id: "workers_ai", label: "Workers AI", signup: "built in on Cloudflare (free daily allowance)", models: [] },
];

/** Workers AI models that run on the Workers Free plan (checked 2026-12-14), one per seat so fallbacks stay diverse. */
export const WORKERS_AI_SEAT: Record<SeatKey, string> = {
  claude: "@cf/openai/gpt-oss-120b",
  chatgpt: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  gemini: "@cf/google/gemma-4-26b-a4b-it",
  deepseek: "@cf/qwen/qwen3.8-27b",
  grok: "@cf/mistralai/mistral-small-3.1-24b-instruct",
  openrouter: "@cf/zai-org/glm-4.7-flash",
  gemma: "@cf/google/gemma-4-26b-a4b-it",
  vision: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
};
export const WORKERS_AI_SYNTH = "@cf/openai/gpt-oss-120b";

/** Providers you can use right now: keyed ones with a key set, then Workers AI if the binding exists. */
export function availableProviders(env: Record<string, string | undefined>, workersAi: boolean): Provider[] {
  return PROVIDERS.filter((p) => (p.keyEnv ? Boolean(env[p.keyEnv]) : workersAi));
}

/** Worth trying the next provider? Credits, limits, auth, outages, timeouts, empty output — yes. Bad input — no. */
export function shouldFallback(message: string): boolean {
  return /credits|rate limit|limit exceeded|quota|HTTP (401|402|403|404|408|409|425|429|5\d\d)|timed out|timeout|empty response|ran out of tokens|not available|overloaded|fetch failed|network/i.test(message);
}

const SKIP = /embed|rerank|guard|whisper|tts|speech|audio|image-gen|imagen|moderation|safety|retriev|vlm-embed|ocr/i;
const PREFER = [/gpt-oss-120b/i, /llama-?3\.3-70b|llama-4/i, /qwen.?3/i, /gemini-[\d.]+-(flash|pro)/i, /gemma/i, /mistral-(large|medium|small)/i, /deepseek/i, /glm/i, /kimi/i, /llama/i];

/** Pick a chat model from a provider's live list: known-good families first, never embeddings/guards/audio. */
export function pickModel(ids: string[], offset = 0): string | null {
  const usable = ids.filter((i) => !SKIP.test(i));
  const ranked: string[] = [];
  for (const re of PREFER) for (const i of usable) if (re.test(i) && !ranked.includes(i)) ranked.push(i);
  const pool = ranked.length ? ranked : usable;
  return pool.length ? (pool[offset % pool.length] ?? null) : null;
}

/** Model for a seat on a provider: env override (e.g. GROQ_MODEL), else its verified list rotated by seat, else discovered. */
export function modelFor(p: Provider, seatIndex: number, env: Record<string, string | undefined>, discovered: string[] | null): string | null {
  const override = p.keyEnv ? env[`${p.keyEnv.replace(/_API_KEY$|_TOKEN$/, "")}_MODEL`] : undefined;
  if (override) return override;
  if (p.models.length) return p.models[seatIndex % p.models.length] ?? null;
  return discovered ? pickModel(discovered, seatIndex) : null;
}

/** Card label when a fallback answered: honest about who actually wrote it (never shown as the paid seat). */
export const servedLabel = (p: Pick<Provider, "label">, model: string) => `${p.label} · ${model.replace(/^@cf\//, "")}`;
