import "server-only";
import type { Db } from "./db";
import { SEAT_API_MODELS } from "./council";
import { buildDigestPrompt, canonicalUrl, classifyTopics, dedupe, NEWS_SOURCES, parseDigest, parseSource, rank, type ParsedNews } from "./news";
import { callOpenRouter, errorText } from "./openrouter";
import type { NewsItem } from "./types";

const UA = { "User-Agent": "kai-council-mesh/0.2 (+https://github.com/Kai8karma/KAI)" };
/** Digests run on a $0 seat: free models may train on prompts, and these prompts hold only public abstracts. */
export const DIGEST_MODEL = SEAT_API_MODELS.openrouter;
const KEEP_DAYS = 30;

async function fetchSource(s: (typeof NEWS_SOURCES)[number]): Promise<ParsedNews[]> {
  const res = await fetch(s.url, { headers: UA, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseSource(s, await res.text());
}

export async function digestItem(db: Db, item: NewsItem): Promise<NewsItem> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("No OPENROUTER_API_KEY: digests are off.");
  const r = await callOpenRouter(key, DIGEST_MODEL, buildDigestPrompt(item), 1200);
  const d = parseDigest(r.text);
  if (!d) throw new Error("Digest was not valid JSON");
  return db.update("news_items", item.id, { digest: { ...d, model: DIGEST_MODEL } });
}

/**
 * Pull every source in parallel (each fails soft), add items not seen before, drop items older than 30 days,
 * then write production digests for the top new papers/models (free model, up to `digests`).
 */
export async function refreshNews(db: Db, digests = 5) {
  const settled = await Promise.allSettled(NEWS_SOURCES.map(fetchSource));
  const sources = settled.map((r, i) => ({ id: NEWS_SOURCES[i]?.id ?? "?", ok: r.status === "fulfilled", n: r.status === "fulfilled" ? r.value.length : 0, error: r.status === "rejected" ? errorText(r.reason) : undefined }));
  const fetched = dedupe(settled.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
  const existing = await db.list("news_items");
  const have = new Set(existing.map((i) => canonicalUrl(i.url)));
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  const added: NewsItem[] = [];
  for (const p of fetched) {
    if (have.has(canonicalUrl(p.url))) continue;
    if (p.published_at && Date.parse(p.published_at) < cutoff) continue;
    added.push(await db.insert("news_items", { ...p, url: canonicalUrl(p.url), topics: classifyTopics(p), digest: null }));
  }
  let pruned = 0;
  for (const old of existing) {
    if (old.published_at && Date.parse(old.published_at) < cutoff) {
      await db.remove("news_items", old.id);
      pruned++;
    }
  }
  const digested: string[] = [];
  const digestErrors: string[] = [];
  if (process.env.OPENROUTER_API_KEY) {
    for (const item of rank(added.filter((i) => i.kind !== "news")).slice(0, digests)) {
      try {
        await digestItem(db, item);
        digested.push(item.title);
      } catch (e) {
        digestErrors.push(`${item.title.slice(0, 40)}: ${errorText(e)}`);
        if (/credits|rate limit/i.test(errorText(e))) break;
      }
    }
  }
  return { added: added.length, pruned, digested: digested.length, digest_errors: digestErrors, sources };
}
