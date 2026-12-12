import "server-only";
import { parseArxiv, parseCrossref, parseOpenAlex, parseWayback, parseWikipedia, type EvidenceItem, type ToolId } from "./evidence";

// Free public APIs. Each call is time-boxed and fails soft: a council never waits on, or breaks because of, a tool.
const UA = { "User-Agent": "kai-council-mesh/0.2 (+https://github.com/Kai8karma/KAI)" };

async function get(url: string, as: "json" | "text" = "json"): Promise<unknown> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(res.status === 429 ? "rate limited" : `HTTP ${res.status}`);
  return as === "json" ? res.json() : res.text();
}

const q = encodeURIComponent;
const RUN: Record<ToolId, (query: string) => Promise<EvidenceItem[]>> = {
  wikipedia: async (s) => parseWikipedia(await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${q(s)}&limit=3`)),
  // OpenAlex rate-limits anonymous search under load; a free key (OPENALEX_API_KEY) removes that.
  openalex: async (s) => parseOpenAlex(await get(`https://api.openalex.org/works?search=${q(s)}&per-page=3&select=id,doi,display_name,publication_year,cited_by_count${process.env.OPENALEX_API_KEY ? `&api_key=${q(process.env.OPENALEX_API_KEY)}` : ""}`)),
  crossref: async (s) => parseCrossref(await get(`https://api.crossref.org/works?query=${q(s)}&rows=3&select=DOI,title,issued,URL`)),
  arxiv: async (s) => parseArxiv((await get(`https://export.arxiv.org/api/query?search_query=${q(s.split(" ").slice(0, 3).map((w) => `all:${w}`).join(" AND "))}&max_results=3`, "text")) as string),
};

export async function gatherEvidence(tools: ToolId[], query: string): Promise<{ items: EvidenceItem[]; used: Array<{ tool: ToolId; ok: boolean; n: number; error?: string }> }> {
  if (!query || !tools.length) return { items: [], used: [] };
  const settled = await Promise.allSettled(tools.map((t) => RUN[t](query)));
  const items: EvidenceItem[] = [];
  const used = settled.map((r, i) => {
    const tool = tools[i] as ToolId;
    if (r.status === "fulfilled") {
      items.push(...r.value);
      return { tool, ok: true, n: r.value.length };
    }
    return { tool, ok: false, n: 0, error: r.reason instanceof Error ? (r.reason.name === "TimeoutError" ? "timed out" : r.reason.message) : "failed" };
  });
  return { items, used };
}

/** Internet Archive availability for up to 6 cited links. */
export async function checkSources(urls: string[]): Promise<Array<{ url: string; archived: boolean }>> {
  const list = [...new Set(urls)].filter((u) => /^https?:\/\//.test(u)).slice(0, 6);
  const settled = await Promise.allSettled(list.map(async (u) => ({ url: u, archived: parseWayback(await get(`https://archive.org/wayback/available?url=${q(u)}`)).archived })));
  return settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
}
