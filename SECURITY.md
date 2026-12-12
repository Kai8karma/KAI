# Security Policy

## Report a vulnerability
Use **GitHub Security Advisories → Report a vulnerability** (private). Do not open a public issue.
We aim to acknowledge within 72 hours.

## What we protect
- **Keys server-side only.** `.env` is git-ignored; only `.env.example` is committed. `NEXT_PUBLIC_*` vars are the only ones that reach the browser (Supabase URL + anon key, which are safe with RLS).
- **Row-Level Security on every table.** Each row carries `user_id default auth.uid()`; policies allow only `user_id = auth.uid()`. `audit_logs` is insert + select only — no update, no delete.
- **Public profile** (`/p/<username>`) is served by a `security definer` function that returns only name, bio, photo, links and active program links — never earnings.
- **Redact before free-tier.** `lib/redact.ts` strips secrets, emails, phone numbers, private URLs and key material before any prompt goes to a free model (free models may train on prompts). The client shows a "Redacted N items" preview; the server runs the authoritative pass again.
- **Vault rejects secrets** on save (`containsSecret`).
- **Demo mode** (local JSON file DB, no auth) refuses to run in production unless `ALLOW_DEMO_MODE=true` is set explicitly.
- CI runs a secret scan (gitleaks) on every push and PR.

## Scope — fail-closed
KAI only talks to services **you** connect with **your** keys. It does not scrape public content, bypass WAFs or rate limits, evade bans, or scan systems.
Security research on KAI itself: only against your own self-hosted instance. Any security tooling added to this repo must read an explicit scope file and **refuse to run if the target is not listed** (fail-closed). Lab isolation only. Only test systems you own or have written permission to test.

## Supported versions
`main` only. Older releases are not patched — upgrade to latest.
