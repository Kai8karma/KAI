import { ok } from "@/lib/api";
import { supabaseConfigured } from "@/lib/db";
import { API_MODELS } from "@/lib/council";

export const dynamic = "force-dynamic";

// Public on purpose (needed before sign-in). Booleans only — never keys.
export async function GET() {
  return ok({ mode: supabaseConfigured() ? "supabase" : "demo", fanout_enabled: Boolean(process.env.OPENROUTER_API_KEY), agent_enabled: Boolean(process.env.KAI_GITHUB_TOKEN), api_models: API_MODELS });
}
