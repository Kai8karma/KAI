import { ok } from "@/lib/api";
import { supabaseConfigured } from "@/lib/db";
import { API_MODELS } from "@/lib/council";
import { llmAvailable } from "@/lib/llm";

export const dynamic = "force-dynamic";

// Public on purpose (needed before sign-in). Booleans only — never keys.
export async function GET() {
  const llm = await llmAvailable();
  return ok({ mode: supabaseConfigured() ? "supabase" : "demo", fanout_enabled: llm.any, providers: { openrouter: llm.openrouter, free: llm.free }, agent_enabled: Boolean(process.env.KAI_GITHUB_TOKEN), api_models: API_MODELS });
}
