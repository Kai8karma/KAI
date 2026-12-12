import "server-only";
import type { Db } from "./db";
import { HttpError } from "./api";
import { PROMPT_VERSION, sessionCode } from "./council";
import type { CouncilSession, Goal, SessionDetail, User } from "./types";

const byCreated = <T extends { created_at: string }>(a: T, b: T) => a.created_at.localeCompare(b.created_at);

export async function loadSession(db: Db, id: string): Promise<CouncilSession> {
  const s = await db.get("council_sessions", id);
  if (!s) throw new HttpError(404, "NOT_FOUND", "Council session not found.", id);
  return s;
}

export async function sessionDetail(db: Db, id: string): Promise<SessionDetail> {
  const session = await loadSession(db, id);
  const cards = await db.list("council_cards", { session_id: id });
  return { session, cards: cards.sort(byCreated) };
}

export function assertOpen(s: CouncilSession): void {
  if (s.status !== "open") throw new HttpError(409, "SESSION_CLOSED", "This Council session is already finalized.", s.id);
}

export async function nextSessionCode(db: Db): Promise<string> {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const n = (await db.list("council_sessions")).filter((s) => s.code.includes(today)).length;
  return sessionCode(now, n + 1);
}

export async function profile(db: Db): Promise<User | null> {
  return (await db.list("users"))[0] ?? null;
}

/** One place that creates a Council session (Ask form and Roadmap pipeline). */
export async function createSession(db: Db, input: { question: string; link?: string | null; goal: Goal; master_context_id?: string | null; repo?: string | null; tier?: "standard" | "max" }): Promise<CouncilSession> {
  let mcId = input.master_context_id ?? null;
  if (mcId && !(await db.get("vault_items", mcId))) throw new HttpError(400, "BAD_CONTEXT", "Master context not found.");
  if (input.master_context_id === undefined) mcId = (await db.list("vault_items", { type: "master_context" }))[0]?.id ?? null;
  return db.insert("council_sessions", {
    code: await nextSessionCode(db),
    question: input.question,
    link: input.link ?? null,
    goal: input.goal,
    master_context_id: mcId,
    prompt_version: PROMPT_VERSION,
    status: "open",
    final_answer: null,
    draft_final: null,
    repo: input.repo ?? null,
    tier: input.tier ?? "standard",
    dissent_log: "",
    finalized_at: null,
  });
}
