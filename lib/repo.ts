// GitHub repo helpers: pure + isomorphic. Network calls live in lib/github.ts (server-only).

/** Accepts "owner/name" or a github.com URL. Returns "owner/name" or null. */
export function parseRepo(input: string | null | undefined): string | null {
  const s = (input ?? "").trim().replace(/\.git$/, "").replace(/\/+$/, "");
  if (!s) return null;
  const m = s.match(/^(?:https?:\/\/(?:www\.)?github\.com\/)?([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:\/.*)?$/);
  if (!m || m[2] === "." || m[2] === "..") return null;
  return `${m[1]}/${m[2]}`;
}

export interface RepoSnapshot {
  repo: string;
  description: string | null;
  default_branch: string;
  readme: string | null;
  paths: string[];
  issues: string[];
  commits: string[];
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n…[truncated]` : t);

/** Bounded prompt section: README ≤ 6k chars, ≤ 150 paths, ≤ 10 issues, ≤ 5 commits. */
export function formatRepoContext(r: RepoSnapshot): string {
  return [
    `## Repository: ${r.repo} (branch ${r.default_branch})`,
    r.description ? `Description: ${r.description}` : null,
    r.readme ? `### README\n${clip(r.readme.trim(), 6000)}` : null,
    r.paths.length ? `### Files (${r.paths.length > 150 ? "first 150" : r.paths.length})\n${r.paths.slice(0, 150).join("\n")}` : null,
    r.issues.length ? `### Open issues\n${r.issues.slice(0, 10).map((i) => `- ${i}`).join("\n")}` : null,
    r.commits.length ? `### Recent commits\n${r.commits.slice(0, 5).map((c) => `- ${c}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}
