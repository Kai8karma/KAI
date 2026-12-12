import { getCtx, handle, HttpError, ok, parseBody } from "@/lib/api";
import { SessionActionSchema, toMarkdown } from "@/lib/council";
import { sessionDetail } from "@/lib/server";

export const dynamic = "force-dynamic";

// Final Answer buttons: Save to Vault (Research), Save as Brief, Publish to Queue (Draft).
// "Generate Images" uses /api/images. Nothing is posted anywhere by the app.
export const POST = handle(async (req: Request) => {
  const { db, audit } = await getCtx(req);
  const body = await parseBody(req, SessionActionSchema);
  const detail = await sessionDetail(db, body.session_id);
  const f = detail.session.final_answer;
  if (!f) throw new HttpError(400, "NOT_FINAL", "Finalize the Council first.", body.session_id);
  const now = new Date().toISOString();

  if (body.action === "publish_queue") {
    const item = await db.insert("publish_queue", {
      title: f.title,
      kind: "council_final",
      content: `${f.summary}\n\nNext steps:\n${f.next_steps || "—"}`,
      status: "Draft",
      affiliate_link: null,
      source: "council",
      source_id: detail.session.id,
      scheduled_for: null,
      updated_at: now,
    });
    await audit("queue.add", { queue_id: item.id, from: "council", session_id: detail.session.id });
    return ok({ queue_id: item.id }, 201);
  }

  const brief = body.action === "save_brief";
  const item = await db.insert("vault_items", {
    title: brief ? `Brief: ${f.title}` : `${detail.session.code} — ${f.title}`,
    type: brief ? "brief" : "research",
    content: brief ? `# ${f.title}\n\n${f.summary}\n\n## Risks\n${f.risks}\n\n## Next steps\n${f.next_steps}` : toMarkdown(detail),
    tags: ["council", detail.session.goal.toLowerCase()],
    source_link: detail.session.link,
    council_session_id: detail.session.id,
    model_tag: "all",
    updated_at: now,
  });
  await audit(brief ? "vault.save_brief" : "vault.save_council", { vault_id: item.id, session_id: detail.session.id });
  return ok({ vault_id: item.id }, 201);
});
