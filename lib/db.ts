import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Insert, TableName, Tables } from "./types";

// Minimal table gateway. Two backends:
//  - SupabaseDb: Postgres via the signed-in user's JWT, so RLS enforces ownership.
//  - FileDb: local demo mode (.data/demo-db.json) so `npm run dev` works with no keys.
// Domain logic lives in lib/{council,mesh,affiliates,earnings,vault}.ts and only uses this.

export type Where<T extends TableName> = Partial<Pick<Tables[T], keyof Tables[T]>>;

export interface Db {
  readonly mode: "supabase" | "demo";
  list<T extends TableName>(table: T, where?: Where<T>): Promise<Tables[T][]>;
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null>;
  insert<T extends TableName>(table: T, row: Insert<T>): Promise<Tables[T]>;
  /** One round trip for many rows (Cloudflare Workers allow 50 subrequests per request). */
  insertMany<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Tables[T][]>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
}

export class DbError extends Error {}

// ---------- Supabase ----------

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function supabaseForToken(accessToken: string): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export class SupabaseDb implements Db {
  readonly mode = "supabase" as const;
  constructor(private readonly sb: SupabaseClient) {}

  async list<T extends TableName>(table: T, where?: Where<T>): Promise<Tables[T][]> {
    let q = this.sb.from(table).select("*");
    if (where) q = q.match(where as Record<string, unknown>);
    const { data, error } = await q.order("created_at", { ascending: true });
    if (error) throw new DbError(`list ${table} failed`);
    return (data ?? []) as Tables[T][];
  }

  async get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null> {
    const { data, error } = await this.sb.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw new DbError(`get ${table} failed`);
    return (data as Tables[T] | null) ?? null;
  }

  async insert<T extends TableName>(table: T, row: Insert<T>): Promise<Tables[T]> {
    // user_id is filled by the column default auth.uid() (see supabase/schema.sql).
    const { data, error } = await this.sb.from(table).insert(row).select("*").single();
    if (error || !data) throw new DbError(`insert ${table} failed`);
    return data as Tables[T];
  }

  async insertMany<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Tables[T][]> {
    if (!rows.length) return [];
    const { data, error } = await this.sb.from(table).insert(rows).select("*");
    if (error || !data) throw new DbError(`insert ${table} failed`);
    return data as Tables[T][];
  }

  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]> {
    const { id: _ignored, created_at: _c, ...rest } = patch as Record<string, unknown>;
    void _ignored;
    void _c;
    const { data, error } = await this.sb.from(table).update(rest).eq("id", id).select("*").single();
    if (error || !data) throw new DbError(`update ${table} failed`);
    return data as Tables[T];
  }

  async remove<T extends TableName>(table: T, id: string): Promise<void> {
    const { error } = await this.sb.from(table).delete().eq("id", id);
    if (error) throw new DbError(`delete ${table} failed`);
  }
}

// ---------- Local demo file ----------

type Store = { [K in TableName]: Tables[K][] };

const EMPTY: Store = {
  users: [],
  subscriptions: [],
  council_sessions: [],
  council_cards: [],
  affiliates: [],
  earnings: [],
  vault_items: [],
  pipelines: [],
  pipeline_runs: [],
  images: [],
  publish_queue: [],
  audit_logs: [],
  kg_edges: [],
  roadmap_items: [],
  news_items: [],
};

// Serverless hosts (Vercel) only allow writes under /tmp; data there is throwaway by design.
const FILE = process.env.VERCEL ? "/tmp/kai-demo-db.json" : path.join(process.cwd(), ".data", "demo-db.json");

// Serialise writes so concurrent requests in dev cannot clobber the file.
let chain: Promise<unknown> = Promise.resolve();
function serial<R>(fn: () => Promise<R>): Promise<R> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(FILE, "utf8");
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<Store>) };
  } catch {
    return structuredClone(EMPTY);
  }
}

async function writeStore(s: Store): Promise<void> {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(s, null, 2), "utf8");
  await fs.rename(tmp, FILE);
}

function matches<T extends TableName>(row: Tables[T], where?: Where<T>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => (row as unknown as Record<string, unknown>)[k] === v);
}

export class FileDb implements Db {
  readonly mode = "demo" as const;

  async insertMany<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Tables[T][]> {
    const out: Tables[T][] = [];
    for (const r of rows) out.push(await this.insert(table, r));
    return out;
  }

  async list<T extends TableName>(table: T, where?: Where<T>): Promise<Tables[T][]> {
    const s = await readStore();
    return (s[table] as Tables[T][]).filter((r) => matches(r, where));
  }

  async get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null> {
    const s = await readStore();
    return (s[table] as Tables[T][]).find((r) => (r as { id: string }).id === id) ?? null;
  }

  insert<T extends TableName>(table: T, row: Insert<T>): Promise<Tables[T]> {
    return serial(async () => {
      const s = await readStore();
      const full = { id: randomUUID(), ...row, created_at: new Date().toISOString() } as unknown as Tables[T];
      (s[table] as Tables[T][]).push(full);
      await writeStore(s);
      return full;
    });
  }

  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]> {
    return serial(async () => {
      const s = await readStore();
      const rows = s[table] as Tables[T][];
      const i = rows.findIndex((r) => (r as { id: string }).id === id);
      const current = rows[i];
      if (i < 0 || !current) throw new DbError(`update ${table} failed: not found`);
      const next = { ...current, ...patch, id, created_at: (current as { created_at: string }).created_at } as Tables[T];
      rows[i] = next;
      await writeStore(s);
      return next;
    });
  }

  remove<T extends TableName>(table: T, id: string): Promise<void> {
    return serial(async () => {
      const s = await readStore();
      (s as unknown as Record<string, Array<{ id: string }>>)[table] = (s[table] as unknown as Array<{ id: string }>).filter((r) => r.id !== id);
      await writeStore(s);
    });
  }
}
