import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type output } from "zod";
import { createClient } from "@supabase/supabase-js";
import { DbError, FileDb, SupabaseDb, supabaseConfigured, supabaseForToken, type Db } from "./db";
import { ensureSeeded } from "./seed";
import type { ApiError } from "./types";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly sessionId?: string,
  ) {
    super(message);
  }
}

export interface Ctx {
  db: Db;
  actor: string; // who: the signed-in email ("demo" in local demo mode)
  audit: (action: string, payload?: Record<string, unknown>) => Promise<void>;
}

async function resolveDb(req: Request): Promise<{ db: Db; email: string }> {
  if (!supabaseConfigured()) {
    // Fail-closed: no auth backend in production unless explicitly allowed.
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_MODE !== "true") {
      throw new HttpError(503, "NOT_CONFIGURED", "Supabase is not configured on this server.");
    }
    return { db: new FileDb(), email: "demo" };
  }

  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "UNAUTHENTICATED", "Sign in required.");

  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "UNAUTHENTICATED", "Session expired. Sign in again.");

  const allowed = (process.env.ALLOWED_EMAIL ?? "").trim().toLowerCase();
  if (allowed && (data.user.email ?? "").toLowerCase() !== allowed) {
    throw new HttpError(403, "FORBIDDEN", "This Council Mesh is single-user.");
  }
  return { db: new SupabaseDb(supabaseForToken(token)), email: data.user.email ?? "unknown" };
}

export async function getCtx(req: Request): Promise<Ctx> {
  const { db, email } = await resolveDb(req);
  await ensureSeeded(db, email);
  return {
    db,
    actor: email,
    audit: async (action, payload = {}) => {
      await db.insert("audit_logs", { action, payload_json: { who: email, ...payload } });
    },
  };
}

export async function parseBody<S extends ZodTypeAny>(req: Request, schema: S): Promise<output<S>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "BAD_JSON", "Body must be JSON.");
  }
  return schema.parse(json);
}

export function ok<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Wraps a handler: consistent { error, code, session_id? }; never leaks stacks or keys. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      let body: ApiError;
      let status: number;
      if (e instanceof HttpError) {
        status = e.status;
        body = { error: e.message, code: e.code, ...(e.sessionId ? { session_id: e.sessionId } : {}) };
      } else if (e instanceof ZodError) {
        status = 400;
        const first = e.issues[0];
        body = { error: first ? `${first.path.join(".") || "body"}: ${first.message}` : "Invalid input", code: "VALIDATION" };
      } else if (e instanceof DbError) {
        status = 500;
        body = { error: "Database error.", code: "DB_ERROR" };
        console.error(e.message);
      } else {
        status = 500;
        body = { error: "Unexpected error.", code: "INTERNAL" };
        console.error(e instanceof Error ? e.message : "unknown error");
      }
      return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
    }
  };
}
