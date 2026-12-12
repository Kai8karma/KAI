// Stage 2 link router (docs/spec/09 + MASTER-PROMPT corrections). Pure + isomorphic.
// Never pretends a provider can do what it can't:
//  - Meta Graph reads/publishes OWN connected accounts only; no public-link scraping.
//  - LinkedIn is never routed via Meta.
//  - NotebookLM uses existing YouTube captions; it does not transcribe audio.
import type { RunSource, SourceType } from "./types";

/** Connectors that are actually wired (OAuth). v0.1: none — every route is manual paste. */
export interface Connected {
  meta_graph: boolean;
}
export const NOT_CONNECTED: Connected = { meta_graph: false };

function host(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
}

/** `ownHandles` = your connected IG/FB handles; a Meta link is "own" only if its path contains one. */
export function classifyLink(raw: string, ownHandles: string[] = []): SourceType {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return "file";
  }
  const h = host(url);
  if (h === "youtu.be" || h.endsWith("youtube.com")) return "youtube";
  if (h.endsWith("linkedin.com") || h === "lnkd.in") return "linkedin";
  if (h === "x.com" || h === "twitter.com") return "x";
  if (h.endsWith("instagram.com") || h.endsWith("facebook.com") || h === "fb.watch") {
    const parts = url.pathname.toLowerCase().split("/");
    return ownHandles.some((hd) => hd && parts.includes(hd.toLowerCase().replace(/^@/, ""))) ? "meta_own" : "meta_public";
  }
  if (/\.(pdf|docx?|pptx?|txt|md)$/i.test(url.pathname)) return "file";
  return "web";
}

export function routeSource(url: string, type: SourceType, connected: Connected = NOT_CONNECTED, noCaptions = false): RunSource {
  const base = { url, type, no_captions: noCaptions, pasted: "" };
  switch (type) {
    case "youtube":
      return noCaptions
        ? { ...base, provider: "manual", mode: "manual", status: "blocked", reason: "NotebookLM needs captions — paste transcript manually." }
        : {
            ...base,
            provider: "notebooklm",
            mode: "manual",
            status: "waiting",
            // NotebookLM has no public consumer API: add the source there, paste summary + timestamp citations here.
            reason: "Add as a NotebookLM source (+ YouTube Data API for title/desc), then paste summary + timestamp citations.",
          };
    case "meta_own":
      return connected.meta_graph
        ? { ...base, provider: "meta_graph", mode: "api", status: "waiting", reason: "Your account — read media, insights, comments via Meta Graph API." }
        : { ...base, provider: "meta_graph", mode: "manual", status: "waiting", reason: "Your account, but Meta Graph isn't connected yet — paste the caption." };
    case "meta_public":
      return { ...base, provider: "meta_ai", mode: "manual", status: "waiting", reason: "Public link — paste caption, we do not scrape. Meta AI social search can help." };
    case "linkedin":
      return { ...base, provider: "linkedin", mode: "manual", status: "waiting", reason: "LinkedIn — paste the post text (LinkedIn API for your own posts later). Never via Meta." };
    case "x":
      return { ...base, provider: "manual", mode: "manual", status: "waiting", reason: "X post — paste the text." };
    case "web":
      return { ...base, provider: "web", mode: "manual", status: "waiting", reason: "Article — paste the text (server-side fetch is off in v0.1)." };
    case "file":
      return { ...base, provider: "manual", mode: "manual", status: "waiting", reason: "File — paste its text." };
  }
}

export function routeLink(raw: string, noCaptions = false): RunSource {
  return routeSource(raw, classifyLink(raw), NOT_CONNECTED, noCaptions);
}
