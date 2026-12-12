# Contributing to KAI · Council Mesh

## 30-second start
1. Fork, clone, `npm install`
2. `cp .env.example .env.local` — leave Supabase blank to run in **demo mode** (local JSON DB, no login)
3. `npm run dev` → http://localhost:3000
4. Pick a `good-first-issue`, PR to `main` with a clear title + a test

Before pushing: `npm run typecheck && npm run lint && npm test && npm run build`

## Council-driven development (we dogfood)
KAI is built *with* KAI — the same way Warp is built in Warp and Claude Code is built with Claude Code.

1. Every non-trivial feature or design decision starts as a **Council session** in your own KAI instance: question + goal (`Build`), at least 2 models, every card voted, dissent reasons written.
2. Finalize it. Click **Copy markdown** on the Final Answer.
3. Commit that markdown to [`council/`](council/) as `COUNCIL-YYYY-MM-DD-NNN.md` in the same PR.
4. Link it in the PR description. Reviewers read the dissent log first.

No session file → reviewers can ask for one. Typos and one-line fixes are exempt.

## Hard rules (PRs that break these are closed)
- No secrets in code, tests or PRs. Keys in `.env` only, server-side.
- **Earned ≠ Received.** Never auto-flip Received. Received changes only through Mark Received (date + method + amount) or Revert. Touching that logic? Add a test in `tests/money.test.ts`.
- Every Council finalize writes a dissent log + an audit log.
- Mobile first: 390px, 44px touch targets, no hover-only actions.
- No scraping public content. Public links = manual paste.
- No auto-post, auto-pay, auto-send. A human taps every step.
- Redact before any free-tier send.
- `$0` to run, test and contribute. No paid service may become required.
- Do not hardcode affiliate links — they live in each user's own data.

## Good first issues
- Add a pipeline template (`lib/pipeline.ts` → `TEMPLATES`)
- Add redact test cases (`tests/redact.test.ts`)
- Improve the PWA install banner
- Translate the README

Be kind, be direct, ship proof. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
