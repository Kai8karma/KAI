import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { fetchRepoFile } from "@/lib/github";
import { parseRepo } from "@/lib/repo";
import { classifyItem, ImportRoadmapSchema, parseRoadmap } from "@/lib/roadmap";

export const dynamic = "force-dynamic";

// Reads ROADMAP.md from the repo and adds new items. Re-import is safe: existing titles are kept as they are.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, ImportRoadmapSchema);
  const repo = parseRepo(body.repo);
  if (!repo) throw new HttpError(400, "BAD_REPO", "Repo must be owner/name or a github.com link.");
  let md: string;
  try {
    md = await fetchRepoFile(repo, body.path);
  } catch (e) {
    throw new HttpError(400, "NO_ROADMAP", `Could not read ${body.path} in ${repo}: ${e instanceof Error ? e.message : "error"}`);
  }
  const parsed = parseRoadmap(md);
  if (!parsed.length) throw new HttpError(400, "EMPTY_ROADMAP", `${body.path} has no bullet items to import.`);
  const existing = await db.list("roadmap_items", { repo });
  const have = new Set(existing.map((i) => `${i.phase}|${i.title}`));
  let added = 0;
  const now = new Date().toISOString();
  for (const [n, p] of parsed.entries()) {
    if (have.has(`${p.phase}|${p.title}`)) continue;
    await db.insert("roadmap_items", {
      repo,
      phase: p.phase,
      title: p.title,
      detail: p.detail,
      kind: classifyItem(`${p.title} ${p.detail}`),
      status: p.done ? "done" : "todo",
      position: existing.length + n,
      session_id: null,
      pr_url: null,
      updated_at: now,
    });
    added++;
  }
  await audit("roadmap.import", { repo, path: body.path, parsed: parsed.length, added });
  return ok({ repo, parsed: parsed.length, added });
});
