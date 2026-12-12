// Free research tools: OpenAlex, Crossref, arXiv, Wikipedia, Wayback. Official public APIs only — no scraping.
// Pure + isomorphic: query building, response parsing, tool choice, bounded prompt sections. Fetching is in lib/tools.ts.
import { extractTerms } from "./graph";
import type { Goal } from "./types";

export type ToolId = "openalex" | "crossref" | "arxiv" | "wikipedia";
export interface EvidenceItem {
  tool: ToolId;
  title: string;
  url: string;
  year?: number;
  note?: string;
}

/** Short keyword query from the question (APIs do better with 3–6 strong terms than with prose). */
export function searchQuery(question: string): string {
  return extractTerms(question, 6).join(" ");
}

const SCHOLARLY = /\b(claim|proof|prove|paper|study|studies|research|evidence|math|mathematics|theorem|science|scientific|historical|history|ancient|vedic|sanskrit|scholar|verify|verified|citation|source)\b/i;

/** Wikipedia for almost everything; scholarly tools when the question is about claims, research or proofs. */
export function chooseTools(input: { kind: string; goal: Goal; question: string }): ToolId[] {
  const tools: ToolId[] = [];
  if (input.kind !== "social") tools.push("wikipedia");
  if (input.kind === "fact_check" || input.goal === "Research" || SCHOLARLY.test(input.question)) tools.push("openalex", "crossref", "arxiv");
  return tools;
}

const clean = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

export function parseOpenAlex(json: unknown): EvidenceItem[] {
  const r = (json as { results?: Array<{ id?: string; doi?: string | null; display_name?: string; publication_year?: number; cited_by_count?: number }> }).results ?? [];
  return r.flatMap((w) => (w.display_name && (w.doi || w.id) ? [{ tool: "openalex" as const, title: clean(w.display_name), url: w.doi ?? (w.id as string), year: w.publication_year, note: w.cited_by_count !== undefined ? `${w.cited_by_count} citations` : undefined }] : []));
}

export function parseCrossref(json: unknown): EvidenceItem[] {
  const r = (json as { message?: { items?: Array<{ DOI?: string; title?: string[]; issued?: { "date-parts"?: number[][] }; URL?: string }> } }).message?.items ?? [];
  return r.flatMap((w) => {
    const title = w.title?.[0];
    if (!title || !w.DOI) return [];
    return [{ tool: "crossref" as const, title: clean(title), url: w.URL ?? `https://doi.org/${w.DOI}`, year: w.issued?.["date-parts"]?.[0]?.[0] }];
  });
}

export function parseArxiv(xml: string): EvidenceItem[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap((m) => {
    const e = m[1] ?? "";
    const id = e.match(/<id>([^<]+)<\/id>/)?.[1];
    const title = e.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const year = Number(e.match(/<published>(\d{4})/)?.[1]);
    return id && title ? [{ tool: "arxiv" as const, title: clean(title), url: id.replace(/^http:/, "https:"), year: Number.isFinite(year) ? year : undefined }] : [];
  });
}

export function parseWikipedia(json: unknown): EvidenceItem[] {
  const r = (json as { pages?: Array<{ key?: string; title?: string; excerpt?: string; description?: string | null }> }).pages ?? [];
  return r.flatMap((p) => (p.key && p.title ? [{ tool: "wikipedia" as const, title: p.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.key)}`, note: clean(p.description || p.excerpt || "").slice(0, 200) || undefined }] : []));
}

/** Wayback: is there an archived copy of a cited link? */
export function parseWayback(json: unknown): { archived: boolean; url?: string } {
  const c = (json as { archived_snapshots?: { closest?: { available?: boolean; url?: string } } }).archived_snapshots?.closest;
  return c?.available && c.url ? { archived: true, url: c.url.replace(/^http:/, "https:") } : { archived: false };
}

const LABEL: Record<ToolId, string> = { openalex: "OpenAlex", crossref: "Crossref", arxiv: "arXiv", wikipedia: "Wikipedia" };

/** Bounded prompt section (≤ 12 items, deduped by URL). Models are told it is a starting point, not proof. */
export function formatEvidence(items: EvidenceItem[]): string | null {
  const seen = new Set<string>();
  const uniq = items.filter((i) => !seen.has(i.url) && seen.add(i.url)).slice(0, 12);
  if (!uniq.length) return null;
  return [
    "## Evidence found by KAI's free research tools (verify before relying on it; cite what you use)",
    ...uniq.map((i) => `- [${LABEL[i.tool]}] ${i.title}${i.year ? ` (${i.year})` : ""}${i.note ? ` — ${i.note}` : ""}\n  ${i.url}`),
  ].join("\n");
}

/** Synth input: which cited links have an archived copy (a dead, unarchived link is a weak source). */
export function formatSourceCheck(checks: Array<{ url: string; archived: boolean }>): string | null {
  if (!checks.length) return null;
  return `## Source check (Internet Archive)\n${checks.map((c) => `- ${c.url}: ${c.archived ? "archived copy exists" : "NO archived copy — treat as weak"}`).join("\n")}`;
}
