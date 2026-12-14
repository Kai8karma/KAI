import "server-only";

// Workers AI embeddings (free daily allowance). Multilingual bge-m3 so Hindi/Hinglish questions match English decisions.
// Off outside Cloudflare (demo, Vercel): callers fall back to keyword recall.
export const EMBED_MODEL = "@cf/baai/bge-m3";

export interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/** The Workers AI binding on Cloudflare deploys; null in demo/Vercel. */
export async function ai(): Promise<AiBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = (await getCloudflareContext({ async: true })).env as { AI?: AiBinding };
    return env.AI ?? null;
  } catch {
    return null;
  }
}

/** One vector per text, or null if Workers AI is unavailable or fails. Never throws. */
export async function embed(texts: string[]): Promise<number[][] | null> {
  if (!texts.length) return [];
  const binding = await ai();
  if (!binding) return null;
  try {
    const r = (await binding.run(EMBED_MODEL, { text: texts.map((t) => t.slice(0, 4000)) })) as { data?: number[][] };
    return r.data && r.data.length === texts.length ? r.data : null;
  } catch {
    return null;
  }
}
