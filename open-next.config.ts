import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Cloudflare Workers via OpenNext. No incremental cache binding needed: every page is
// client-rendered or dynamic, and data lives in Supabase.
export default defineCloudflareConfig();
