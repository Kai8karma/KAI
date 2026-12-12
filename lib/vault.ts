import { z } from "zod";
import { containsSecret } from "./redact";
import type { VaultItem } from "./types";

export const VAULT_TYPES = [
  { id: "master_context", label: "Master Context" },
  { id: "brief", label: "Briefs" },
  { id: "prompt", label: "Prompts" },
  { id: "pipeline", label: "Pipelines" },
  { id: "research", label: "Research" },
] as const;

// Public template. Replace it in your own Vault (Master Context → Edit) — your real context never lives in the repo.
export const DEFAULT_MASTER_CONTEXT = [
  "Role: <what you do, e.g. GTM engineer building systems that ship as code>",
  "Audience: <who you build for>",
  "Proof: <what you have shipped>",
  "Never share: client names, employer code, credentials, real customer data.",
  "Clean-room: own repos are own IP; employer repos stay separate.",
].join("\n");

export function searchVault(items: VaultItem[], query: string, tag: string | null): VaultItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) => {
    if (tag && !i.tags.includes(tag)) return false;
    if (!q) return true;
    return [i.title, i.content, i.tags.join(" "), i.model_tag ?? ""].some((s) => s.toLowerCase().includes(q));
  });
}

export function allTags(items: VaultItem[]): string[] {
  return [...new Set(items.flatMap((i) => i.tags))].sort();
}

export const VaultUpsertSchema = z
  .object({
    id: z.string().uuid().optional(),
    type: z.enum(["master_context", "brief", "prompt", "pipeline", "research"]),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(50000),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
    source_link: z.string().trim().url().max(2000).nullable().default(null),
    council_session_id: z.string().uuid().nullable().default(null),
    model_tag: z.string().trim().max(40).nullable().default(null),
  })
  // "API keys in .env only, never in Vault."
  .refine((v) => !containsSecret(`${v.title}\n${v.content}`), {
    message: "Looks like a key/secret. Secrets belong in .env, never in the Vault.",
    path: ["content"],
  });
