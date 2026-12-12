import "server-only";
import type { Db } from "./db";
import { HttpError } from "./api";
import { itemQuestion } from "./roadmap";
import { createSession } from "./server";
import type { CouncilSession, RoadmapItem } from "./types";

export async function loadItem(db: Db, id: string): Promise<RoadmapItem> {
  const it = await db.get("roadmap_items", id);
  if (!it) throw new HttpError(404, "NOT_FOUND", "Roadmap item not found.");
  return it;
}

/** Opens the item's Council (auto mode answers it when you open it). */
export async function startItem(db: Db, it: RoadmapItem, tier: "standard" | "max" = "standard"): Promise<CouncilSession> {
  const session = await createSession(db, { question: itemQuestion(it.repo, it), goal: "Build", repo: it.repo, tier });
  await db.update("roadmap_items", it.id, { status: "council", session_id: session.id, updated_at: new Date().toISOString() });
  return session;
}
