import "server-only";
import type { RepoSnapshot } from "./repo";

// Read: public repos need no token (60 req/h); KAI_GITHUB_TOKEN raises limits and opens private repos.
// Write: only workflow_dispatch of kai-agent.yml, which opens a DRAFT PR in that repo. Nothing merges by itself.
const token = () => process.env.KAI_GITHUB_TOKEN || null;

async function gh<T>(path: string, init?: RequestInit): Promise<T> {
  const t = token();
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { Accept: "application/vnd.github+json", "User-Agent": "kai-council-mesh", "X-GitHub-Api-Version": "2022-11-28", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(res.status === 404 ? "Not found on GitHub (missing, or a private repo without KAI_GITHUB_TOKEN)" : res.status === 403 ? "GitHub rate limit or no permission" : `GitHub HTTP ${res.status}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

export async function fetchRepoSnapshot(repo: string): Promise<RepoSnapshot> {
  const meta = await gh<{ description: string | null; default_branch: string }>(`/repos/${repo}`);
  const [readme, tree, issues, commits] = await Promise.allSettled([
    gh<{ content: string }>(`/repos/${repo}/readme`).then((r) => new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)))),
    gh<{ tree: Array<{ path: string; type: string }> }>(`/repos/${repo}/git/trees/${meta.default_branch}?recursive=1`).then((r) => r.tree.filter((n) => n.type === "blob").map((n) => n.path)),
    gh<Array<{ number: number; title: string; pull_request?: unknown }>>(`/repos/${repo}/issues?state=open&per_page=20`).then((r) => r.filter((i) => !i.pull_request).map((i) => `#${i.number} ${i.title}`)),
    gh<Array<{ sha: string; commit: { message: string } }>>(`/repos/${repo}/commits?per_page=5`).then((r) => r.map((c) => `${c.sha.slice(0, 7)} ${c.commit.message.split("\n")[0]}`)),
  ]);
  const val = <T,>(r: PromiseSettledResult<T>, d: T) => (r.status === "fulfilled" ? r.value : d);
  return { repo, description: meta.description, default_branch: meta.default_branch, readme: val(readme, null), paths: val(tree, []), issues: val(issues, []), commits: val(commits, []) };
}

export const AGENT_WORKFLOW = "kai-agent.yml";

/** Starts the repo's kai-agent workflow. Needs KAI_GITHUB_TOKEN with Actions: write on that repo. */
export async function dispatchAgent(repo: string, inputs: { task: string; session: string }): Promise<string> {
  if (!token()) throw new Error("Agent is off: set KAI_GITHUB_TOKEN on the server.");
  const meta = await gh<{ default_branch: string }>(`/repos/${repo}`);
  try {
    await gh(`/repos/${repo}/actions/workflows/${AGENT_WORKFLOW}/dispatches`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: meta.default_branch, inputs }) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    throw new Error(msg.startsWith("Not found") ? `No ${AGENT_WORKFLOW} in ${repo}. Copy templates/kai-agent.yml into .github/workflows/ first.` : msg);
  }
  return `https://github.com/${repo}/actions/workflows/${AGENT_WORKFLOW}`;
}

/** Raw text of one file on the default branch. */
export async function fetchRepoFile(repo: string, path: string): Promise<string> {
  const r = await gh<{ content: string }>(`/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`);
  return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
}

/** PRs the agent opened, keyed by session code (title "KAI agent: COUNCIL-…"). */
export async function agentPrs(repo: string): Promise<Map<string, { state: "open" | "merged" | "closed"; url: string }>> {
  const prs = await gh<Array<{ title: string; state: string; merged_at: string | null; html_url: string }>>(`/repos/${repo}/pulls?state=all&per_page=100`);
  const out = new Map<string, { state: "open" | "merged" | "closed"; url: string }>();
  for (const p of prs) {
    const code = p.title.match(/^KAI agent: (COUNCIL-\d{4}-\d{2}-\d{2}-\d{3})$/)?.[1];
    if (code && !out.has(code)) out.set(code, { state: p.merged_at ? "merged" : p.state === "open" ? "open" : "closed", url: p.html_url });
  }
  return out;
}
