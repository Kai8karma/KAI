// News & papers: AI, quantum, chips, new models/weights, research — from free, official feeds and APIs.
// Pure + isomorphic: source list, parsers, topic tagging, dedupe/ranking, and the "use it in production" digest.
import { z } from "zod";

export type NewsKind = "news" | "paper" | "model";
export type Topic = "ai" | "quantum" | "chips" | "models" | "research";
export const TOPICS: Array<{ id: Topic; label: string }> = [
  { id: "ai", label: "AI" },
  { id: "models", label: "Models & weights" },
  { id: "research", label: "Papers" },
  { id: "quantum", label: "Quantum" },
  { id: "chips", label: "Chips" },
];

export interface ParsedNews {
  source: string;
  kind: NewsKind;
  title: string;
  url: string;
  summary: string;
  published_at: string | null;
  code_url: string | null;
  score: number; // upvotes / points / trending, 0 if none
}

export type Parser = "rss" | "arxiv" | "hf_papers" | "hf_models" | "hn";
export interface NewsSource {
  id: string;
  label: string;
  url: string;
  parser: Parser;
  kind: NewsKind;
}

/** All free, keyless, official endpoints (checked 2026-12-12). */
export const NEWS_SOURCES: NewsSource[] = [
  { id: "hf_papers", label: "Hugging Face Daily Papers", url: "https://huggingface.co/api/daily_papers?limit=20", parser: "hf_papers", kind: "paper" },
  { id: "arxiv", label: "arXiv (AI · ML · NLP · quantum · hardware)", url: "https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.LG+OR+cat:cs.CL+OR+cat:quant-ph+OR+cat:cs.AR&sortBy=submittedDate&sortOrder=descending&max_results=25", parser: "arxiv", kind: "paper" },
  { id: "hf_models", label: "Hugging Face trending models", url: "https://huggingface.co/api/models?sort=trendingScore&limit=15", parser: "hf_models", kind: "model" },
  { id: "openai", label: "OpenAI", url: "https://openai.com/news/rss.xml", parser: "rss", kind: "news" },
  { id: "deepmind", label: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml", parser: "rss", kind: "news" },
  { id: "google_research", label: "Google Research", url: "https://research.google/blog/rss/", parser: "rss", kind: "news" },
  { id: "hf_blog", label: "Hugging Face blog", url: "https://huggingface.co/blog/feed.xml", parser: "rss", kind: "news" },
  { id: "nvidia", label: "NVIDIA", url: "https://blogs.nvidia.com/feed/", parser: "rss", kind: "news" },
  { id: "quantum_report", label: "Quantum Computing Report", url: "https://quantumcomputingreport.com/feed/", parser: "rss", kind: "news" },
  { id: "mit_ai", label: "MIT News · AI", url: "https://news.mit.edu/topic/mitartificial-intelligence2-rss.xml", parser: "rss", kind: "news" },
  { id: "hn", label: "Hacker News (AI, 100+ points)", url: "https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&numericFilters=points%3E100&hitsPerPage=20", parser: "hn", kind: "news" },
];

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ") // feeds often entity-encode their HTML; strip it again once decoded
    .replace(/\s+/g, " ")
    .trim();
const iso = (s: string | undefined | null) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1];

/** RSS 2.0 <item> and Atom <entry>. */
export function parseRss(xml: string, source: string): ParsedNews[] {
  const blocks = [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g), ...xml.matchAll(/<entry[\s>]([\s\S]*?)<\/entry>/g)].map((m) => m[1] ?? "");
  return blocks.flatMap((b) => {
    const title = decode(tag(b, "title") ?? "");
    const link = decode(tag(b, "link") ?? "") || b.match(/<link[^>]*href="([^"]+)"/)?.[1] || "";
    if (!title || !/^https?:\/\//.test(link)) return [];
    const summary = decode(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content") ?? "").slice(0, 600);
    return [{ source, kind: "news" as const, title: title.slice(0, 300), url: link, summary, published_at: iso(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date")), code_url: null, score: 0 }];
  });
}

export function parseArxivFeed(xml: string): ParsedNews[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap((m) => {
    const e = m[1] ?? "";
    const id = tag(e, "id");
    const title = decode(tag(e, "title") ?? "");
    if (!id || !title) return [];
    const cats = [...e.matchAll(/<category[^>]*term="([^"]+)"/g)].map((c) => c[1]).join(" ");
    return [{ source: "arxiv", kind: "paper" as const, title, url: id.trim().replace(/^http:/, "https:").replace(/v\d+$/, ""), summary: `${decode(tag(e, "summary") ?? "").slice(0, 700)}${cats ? ` [${cats}]` : ""}`, published_at: iso(tag(e, "published")), code_url: null, score: 0 }];
  });
}

export function parseHfPapers(json: unknown): ParsedNews[] {
  const rows = (json as Array<{ paper?: { id?: string; title?: string; summary?: string; upvotes?: number; publishedAt?: string; githubRepo?: string | null; githubStars?: number } }>) ?? [];
  return rows.flatMap((r) => {
    const p = r.paper;
    if (!p?.id || !p.title) return [];
    return [{ source: "hf_papers", kind: "paper" as const, title: decode(p.title), url: `https://huggingface.co/papers/${p.id}`, summary: decode(p.summary ?? "").slice(0, 700), published_at: iso(p.publishedAt), code_url: p.githubRepo || null, score: (p.upvotes ?? 0) + Math.min(50, Math.round((p.githubStars ?? 0) / 20)) }];
  });
}

export function parseHfModels(json: unknown): ParsedNews[] {
  const rows = (json as Array<{ id?: string; pipeline_tag?: string; tags?: string[]; downloads?: number; likes?: number; trendingScore?: number; createdAt?: string }>) ?? [];
  return rows.flatMap((m) => {
    if (!m.id) return [];
    const license = m.tags?.find((t) => t.startsWith("license:"))?.slice(8);
    const bits = [m.pipeline_tag, license && `license ${license}`, m.downloads !== undefined && `${m.downloads.toLocaleString("en")} downloads`, m.likes !== undefined && `${m.likes} likes`].filter(Boolean);
    return [{ source: "hf_models", kind: "model" as const, title: m.id, url: `https://huggingface.co/${m.id}`, summary: `Open weights on Hugging Face · ${bits.join(" · ")}`, published_at: iso(m.createdAt), code_url: `https://huggingface.co/${m.id}`, score: m.trendingScore ?? 0 }];
  });
}

export function parseHn(json: unknown): ParsedNews[] {
  const hits = (json as { hits?: Array<{ objectID?: string; title?: string; url?: string | null; points?: number; created_at?: string }> }).hits ?? [];
  return hits.flatMap((h) => (h.title && h.objectID ? [{ source: "hn", kind: "news" as const, title: decode(h.title), url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, summary: `${h.points ?? 0} points on Hacker News · https://news.ycombinator.com/item?id=${h.objectID}`, published_at: iso(h.created_at), code_url: null, score: h.points ?? 0 }] : []));
}

export function parseSource(src: NewsSource, body: string): ParsedNews[] {
  const items =
    src.parser === "rss" ? parseRss(body, src.id) : src.parser === "arxiv" ? parseArxivFeed(body) : src.parser === "hn" ? parseHn(JSON.parse(body)) : src.parser === "hf_papers" ? parseHfPapers(JSON.parse(body)) : parseHfModels(JSON.parse(body));
  // Some feeds return their whole archive: keep the newest 25 per source.
  return items
    .map((i) => ({ ...i, source: src.id }))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))
    .slice(0, 25);
}

const T: Array<[Topic, RegExp]> = [
  ["quantum", /\b(quantum|qubits?|quant-ph|superconducting|error[- ]correct\w*|ion trap|photonic computing)\b/i],
  ["chips", /\b(chips?|gpus?|tpus?|npus?|semiconductor\w*|silicon|fab|tsmc|nvidia|blackwell|rubin|asic|accelerator\w*|cs\.AR|hbm|wafer|data ?center)\b/i],
  ["models", /\b(open[- ]weights?|weights|checkpoints?|llms?|gguf|safetensors|mixture[- ]of[- ]experts|moe|\d+(\.\d+)?b(-a\d+b)?\b|(new|open|frontier|foundation|language) models?|model (release|card)|gpt[- ]?\d|claude|gemini|gemma|llama|qwen|mistral|deepseek|grok|phi-?\d|nemotron)/i],
  ["ai", /\b(ai|artificial intelligence|machine learning|neural|llms?|agents?|deep learning|transformers?|reasoning|multimodal|cs\.AI|cs\.LG|cs\.CL)\b/i],
];

/** Topic tags from title + summary; papers are always "research", model releases always "models". */
export function classifyTopics(i: Pick<ParsedNews, "title" | "summary" | "kind">): Topic[] {
  const text = `${i.title} ${i.summary}`;
  const out = new Set<Topic>(T.filter(([, re]) => re.test(text)).map(([t]) => t));
  if (i.kind === "paper") out.add("research");
  if (i.kind === "model") out.add("models");
  return [...out];
}

/** Strip tracking params so the same story from two feeds dedupes. */
export function canonicalUrl(u: string): string {
  try {
    const url = new URL(u);
    url.hash = "";
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|ref$|source$|fbclid|gclid)/i.test(k)) url.searchParams.delete(k);
    return url.toString().replace(/\/$/, "");
  } catch {
    return u;
  }
}

export function dedupe<T extends Pick<ParsedNews, "url">>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = canonicalUrl(i.url);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Newest first, with a boost for community signal (upvotes, points, trending) and for having code. */
export function rank<T extends Pick<ParsedNews, "published_at" | "score" | "code_url">>(items: T[], now = Date.now()): T[] {
  const s = (i: T) => {
    const ageH = i.published_at ? Math.max(0, (now - Date.parse(i.published_at)) / 3_600_000) : 72;
    return Math.log10(1 + i.score) * 8 + (i.code_url ? 6 : 0) - ageH / 6;
  };
  return [...items].sort((a, b) => s(b) - s(a));
}

/** Prompt for a free model: what it is, can I use it in production, and a starting point in code. */
export function buildDigestPrompt(i: Pick<ParsedNews, "title" | "summary" | "url" | "code_url" | "kind">): string {
  return [
    "You help an engineer decide whether a new AI/quantum/chip result is usable in real code. Reply with ONLY one JSON object, no prose, no code fence:",
    '{"what": string (2 sentences, plain words), "production": "ready" | "soon" | "research", "why": string (1 sentence: what decides that), "how_to_use": string (concrete steps to try it in a real project, naming libraries/models if known), "try_it": string (a short code sketch, or "" if there is honestly nothing to run yet)}',
    "Be honest: if there is no code or weights, production is \"research\". Do not invent repositories, APIs or benchmark numbers.",
    `## ${i.kind === "paper" ? "Paper" : i.kind === "model" ? "Model" : "Article"}: ${i.title}`,
    `Link: ${i.url}${i.code_url ? `\nCode/weights: ${i.code_url}` : "\nCode/weights: none listed"}`,
    `Abstract/summary: ${i.summary || "(none)"}`,
  ].join("\n\n");
}

export const DigestSchema = z.object({
  what: z.string().trim().min(1).max(1200),
  production: z.enum(["ready", "soon", "research"]),
  why: z.string().trim().max(600).default(""),
  how_to_use: z.string().trim().max(2500).default(""),
  try_it: z.string().max(4000).default(""),
});
export type Digest = z.infer<typeof DigestSchema>;

export function parseDigest(raw: string): Digest | null {
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const r = DigestSchema.safeParse(JSON.parse(raw.slice(a, b + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Council question for "how do we use this?" — feeds the item into a normal repo-aware Council. */
export function councilQuestion(i: Pick<ParsedNews, "title" | "url" | "kind" | "code_url">, repo?: string | null): string {
  return `${i.kind === "paper" ? "New paper" : i.kind === "model" ? "New open model" : "News"}: "${i.title}" (${i.url}${i.code_url ? `, code: ${i.code_url}` : ""}).\nShould we use this${repo ? ` in ${repo}` : " in our projects"}? If yes, what is the smallest production-ready way to adopt it, what does it replace, and what are the risks and costs?`;
}

export const NEWS_STALE_MS = 6 * 3_600_000;
export const NewsDigestSchema = z.object({ id: z.string().uuid() });
