import { createClient } from "@supabase/supabase-js";
import { handle, HttpError, ok } from "@/lib/api";
import { supabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

// Called every 6 days by Upstash QStash (or the GitHub Actions cron in .github/workflows/keepalive.yml)
// so a free Supabase project doesn't pause. Requires: Authorization: Bearer $CRON_SECRET.
export const GET = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "UNAUTHORIZED", "Bad cron secret.");
  if (!supabaseConfigured()) return ok({ ok: true, mode: "demo" });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("keepalive");
  if (error) throw new HttpError(502, "SUPABASE_DOWN", "Supabase did not answer.");
  return ok({ ok: true, at: data });
});
