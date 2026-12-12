import { createClient } from "@supabase/supabase-js";
import { handle, HttpError, ok } from "@/lib/api";
import { FileDb, supabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export interface PublicProfile {
  display_name: string;
  username: string;
  bio: string;
  links: Array<{ label: string; url: string }>;
  photo: string | null;
  programs: Array<{ program: string; link: string }>;
}

// Public partnership page data. No auth. Safe fields only — never earnings.
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ username: string }> }) => {
  const username = (await params).username.toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/.test(username)) throw new HttpError(404, "NOT_FOUND", "Profile not found.");

  if (supabaseConfigured()) {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", { auth: { persistSession: false } });
    const { data, error } = await sb.rpc("public_profile", { uname: username });
    if (error || !data) throw new HttpError(404, "NOT_FOUND", "Profile not found.");
    return ok(data as PublicProfile);
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_MODE !== "true") throw new HttpError(404, "NOT_FOUND", "Profile not found.");
  const db = new FileDb();
  const u = (await db.list("users")).find((x) => x.username === username && x.profile_public);
  if (!u) throw new HttpError(404, "NOT_FOUND", "Profile not found.");
  const programs = (await db.list("affiliates"))
    .filter((a) => a.status === "Active" && a.link)
    .map((a) => ({ program: a.program, link: a.link }))
    .sort((a, b) => a.program.localeCompare(b.program));
  const out: PublicProfile = { display_name: u.display_name, username, bio: u.bio, links: u.links, photo: u.photo, programs };
  return ok(out);
});
