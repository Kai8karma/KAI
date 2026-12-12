import { z } from "zod";
import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { agentPrs } from "@/lib/github";
import { parseRepo } from "@/lib/repo";
import { deriveStatus, nextItem } from "@/lib/roadmap";
import { startItem } from "@/lib/roadmapServer";

export const dynamic = "force-dynamic";

// Moves items along from what really happened (Council state, agent dispatch, PR open/merged).
// When nothing is in council or building, the next todo item's Council is opened — it only spends
// money when you open it and auto mode runs. Merging and finalizing stay with you.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const repo = parseRepo((await parseBody(req, z.object({ repo: z.string() }))).repo);
  if (!repo) throw new HttpError(400, "BAD_REPO", "Bad repo.");
  const items = (await db.list("roadmap_items", { repo })).sort((a, b) => a.position - b.position);
  let prs = new Map<string, { state: "open" | "merged" | "closed"; url: string }>();
  let prError: string | undefined;
  try {
    prs = await agentPrs(repo);
  } catch (e) {
    prError = e instanceof Error ? e.message : "PR lookup failed";
  }
  const changed: Array<{ title: string; from: string; to: string }> = [];
  for (const it of items) {
    const session = it.session_id ? await db.get("council_sessions", it.session_id) : null;
    const pr = session ? (prs.get(session.code) ?? null) : null;
    const status = deriveStatus(it, session, pr);
    const pr_url = pr?.url ?? it.pr_url;
    if (status !== it.status || pr_url !== it.pr_url) {
      await db.update("roadmap_items", it.id, { status, pr_url, updated_at: new Date().toISOString() });
      changed.push({ title: it.title, from: it.status, to: status });
      it.status = status;
    }
  }
  let started: { title: string; session_id: string } | null = null;
  if (!items.some((i) => i.status === "council" || i.status === "building")) {
    const next = nextItem(items);
    if (next) {
      const s = await startItem(db, next);
      started = { title: next.title, session_id: s.id };
    }
  }
  if (changed.length || started) await audit("roadmap.sync", { repo, changed, started: started?.title });
  return ok({ changed, started, pr_error: prError });
});
