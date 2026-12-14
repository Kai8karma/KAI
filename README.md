<p align="center"><img src="public/logo.svg" alt="KAI · Council Mesh" width="320"></p>

<h1 align="center">KAI · Council Mesh</h1>
<p align="center"><b>One Council for all your AI subscriptions.</b><br>Ask once. Claude, Gemini, DeepSeek, Grok answer and vote. Dissent is logged. You approve. Ship with proof.</p>

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="MIT"></a>
<a href="#mobile"><img src="https://img.shields.io/badge/PWA-offline_read-7C5CFF.svg" alt="PWA"></a>
<a href="#free-tier-first"><img src="https://img.shields.io/badge/cost-%240_free_tier-00A8CC.svg" alt="$0"></a>
</p>

<p align="center"><b>Live:</b> <a href="https://kai-council-mesh.kaimesh.workers.dev">kai-council-mesh.kaimesh.workers.dev</a></p>

<p align="center">
<a href="https://deploy.workers.cloudflare.com/?url=https://github.com/Kai8karma/KAI"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare" height="32"></a>
<a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FKai8karma%2FKAI&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY&envDescription=Leave%20blank%20%2B%20set%20ALLOW_DEMO_MODE%3Dtrue%20for%20a%20throwaway%20demo&project-name=kai-council-mesh"><img src="https://vercel.com/button" alt="Deploy with Vercel" height="32"></a>
</p>


## Why this exists
You pay for 3–4 AI subscriptions. Each lives in its own tab. You retype the same brief four times and lose the thread.
Single-vendor "duet" tools lock you to one model. KAI uses **all** of them — and makes them vote.

- **Vendor-neutral Council** — Agree / Partial / Dissent; a dissent needs a reason; dissent is saved, not hidden
- **Provenance** — every card keeps model, confidence, sources, prompt version, timestamp; every finalize writes an audit log
- **Pipelines** — link → retrieve → council → create → publish queue. Nothing auto-posts.
- **Earn, honestly** — affiliate tracking where **Earned ≠ Received**. Received moves only when you record a payout.
- **Mobile PWA** — install to home screen; Vault and Council history readable offline

## KAI builds KAI
KAI is developed with its own Council, the way Warp is built in Warp and Claude Code is built with Claude Code.
Every non-trivial decision is a Council session first, exported to [`council/`](council/) and linked in the PR.
The first one — [the KAI logo](council/COUNCIL-2026-12-12-001.md) — is also seeded into every new instance, so the first thing you see is KAI deciding about itself.

## Quick start (5 min, $0)
```bash
git clone https://github.com/Kai8karma/KAI.git
cd KAI
npm install
cp .env.example .env.local   # leave Supabase blank → demo mode
npm run dev
```
Open http://localhost:3000. **Demo mode** stores data in `.data/demo-db.json` with no login — try Manual mode first, no API key needed.
Real use: create a free Supabase project, run [`supabase-schema.sql`](supabase-schema.sql), fill the two `NEXT_PUBLIC_SUPABASE_*` vars, restart. Full steps: [docs/DEPLOY.md](docs/DEPLOY.md).

## The six tabs
| Tab | What it does |
|---|---|
| **Council** | Question + optional link + goal. The ask router picks the seats. **Auto mode** (on whenever any model is reachable: OpenRouter, a free provider key, or Workers AI): ask once → every seat answers server-side on its API model → a synthesizer drafts the Final Answer and suggests votes → you review and finalize. Typical cost a few cents per council, shown on screen and in the audit log. Manual paste stays as a fallback (and the only path without a key). Each card: editable answer, confidence slider, source chips, vote chips. Suggest final from majority Agree → Final Answer (Title / Summary / Risks / Next steps / Sources) → Save to Vault · Save as Brief · Generate Images · Publish to Queue. |
| **Superagent** | Attach a GitHub repo and pick Standard or Max models. Seats read the repo; finalized decisions go into a knowledge graph and are recalled in later councils; you mark outcomes and seats get scored (RSI); a finalized plan can be sent to the repo's agent workflow, which opens a **draft PR** you merge. See [docs/AGENT.md](docs/AGENT.md). |
| **News** | AI, models & weights, papers, quantum and chips from 11 free official sources (arXiv, Hugging Face papers + trending models, OpenAI, DeepMind, Google Research, NVIDIA, MIT, Quantum Computing Report, HN). Refreshes when opened if older than 6h. Papers and models get a free-model “can I ship it?” take (ready / soon / research, how to use, code sketch); any item → Ask Council. |
| **Mesh** | Subscriptions table (name, plan, model, cost + any currency, status, last used, value score, duplicate of, capabilities). Plan is free-form (Free / Go / Plus / Pro / Business / Enterprise / anything). Seeded example: Claude Pro $20 + Google AI Pro $19.99 + ChatGPT Go ₹399 + OpenRouter $0 + Meta AI $0 = **$39.99 + ₹399** — totals are summed per currency, never converted. Duplicate detector, ROI, CSV export, "client pays for their stack" toggle, $200 AI budget (USD). |
| **Affiliates** | Profile (name, bio, links, photo) with a public page at `/p/<username>`. Programs with threshold + next payout. **Mark Received** requires date + method + amount. Payout blockers keep money out of the cashout queue. |
| **Earnings** | Earned / Received / Pending / Cashout Ready / Reinvest Available. Earned vs Received bars + program donut (with table view). Reinvest 50/30/20 stays **locked until Received > 0**. Unknown threshold → "Need Payouts screenshot to confirm threshold". |
| **Vault** | Master Context · Briefs · Prompts · Pipelines · Research. Source link + Council session on every item. Tag search. Secrets are rejected on save. |
| **Pipelines** | A Repurpose · B Research · C Build, plus a Custom Builder (plain language → `{id,name,steps[],triggers,outputs}` → approve → save). Publish queue: Draft → Approved → Scheduled → Published, every step a human tap. |

## Hard rules (enforced in code + tests)
1. Earned ≠ Received. Never auto-flipped. Received only via Mark Received (date + method) — DB check constraint too.
2. No auto-post, auto-pay, auto-send. The publish queue's last step is "I posted it".
3. No scraping public content. Public links = manual paste. YouTube without captions is **blocked**, not guessed.
4. Redact before free-tier fanout, with a "Redacted N items" preview. Free models may train on prompts.
5. No secrets in the repo. Keys server-side only. CI runs gitleaks.
6. No WAF/rate-limit bypass, ban evasion or unauthorized scanning. See [SECURITY.md](SECURITY.md) — scope is fail-closed.
7. MIT. $0 free tier to run, test and contribute.
8. Offline read-only cache for Vault + Council history.

## Free tier first
| Layer | Free choice | In this repo |
|---|---|---|
| Hosting (prod) | Cloudflare Workers via OpenNext | `npm run cf:deploy`, `wrangler.jsonc` |
| Hosting (demo) | Vercel Hobby | Deploy button; `ALLOW_DEMO_MODE=true` for a no-login demo |
| DB + auth | Supabase (magic link, RLS on every table) | `supabase-schema.sql` |
| Keepalive | GitHub Actions or Upstash QStash, every 6 days | `.github/workflows/keepalive.yml`, `/api/cron/keepalive` |
| Backup | Neon | `.github/workflows/backup.yml` (skips if unset) |
| AI (auto mode) | OpenRouter first (paid seats cost cents, free seats $0), then every free provider you add a key for, then keyless Workers AI | seat→model map `SEAT_API_MODELS` in `lib/council.ts`; fallback chain in `lib/providers.ts` + `lib/llm.ts` |
| Analytics / errors / email | PostHog / Sentry / Resend | stubs with TODOs in `lib/telemetry.ts` |

## Free model fallbacks
When OpenRouter is out of credits, rate-limited, down or slow, each seat, the draft and news digests drop to the next free provider in this order. A fallback answer is saved and shown under its real provider and model (for example `via Workers AI · openai/gpt-oss-120b (free fallback)`), never as the paid seat, and costs $0. Every attempt that failed is listed in the result and in the audit log.

| Order | Provider | Secret (`npx wrangler secret put …`) | Get a free key | Optional model override |
|---|---|---|---|---|
| 1 | Groq | `GROQ_API_KEY` | console.groq.com/keys | `GROQ_MODEL` |
| 2 | Cerebras | `CEREBRAS_API_KEY` | cloud.cerebras.ai | `CEREBRAS_MODEL` |
| 3 | Google AI Studio (Gemini) | `GEMINI_API_KEY` | aistudio.google.com/apikey | `GEMINI_MODEL` |
| 4 | SambaNova | `SAMBANOVA_API_KEY` | cloud.sambanova.ai | `SAMBANOVA_MODEL` |
| 5 | Hugging Face router | `HF_TOKEN` | huggingface.co/settings/tokens | `HF_MODEL` |
| 6 | NVIDIA NIM | `NVIDIA_API_KEY` | build.nvidia.com | `NVIDIA_MODEL` |
| 7 | Mistral | `MISTRAL_API_KEY` | console.mistral.ai/api-keys | `MISTRAL_MODEL` |
| 8 | Cloudflare Workers AI | none: the `AI` binding in `wrangler.jsonc` | built in (free daily allowance) | per-seat map `WORKERS_AI_SEAT` |

Providers without a fixed model list (Groq, Cerebras, Gemini, Mistral) pick a chat model from their live `/models` list. Free hosts get 30 seconds before the next one is tried. Prompts are redacted before any provider sees them. Free tiers may log or train on prompts: put nothing private in a council you would not post.

## Mobile
390px-first, 44px touch targets, no horizontal scroll, bottom tab bar with purple underline. Install from the browser menu. The service worker (production only) caches the app shell; Vault and Council GETs are cached in IndexedDB and served read-only when offline. Council drafts save to IndexedDB as you type; a question asked offline is queued and sent when you reconnect.

## Scripts
| Command | |
|---|---|
| `npm run dev` | dev server (demo mode without Supabase) |
| `npm run typecheck` / `lint` / `test` | strict TS, ESLint (no `any`, no `console.log`), 25 unit tests |
| `npm run build` | Next.js production build (Vercel) |
| `npm run cf:build` / `cf:preview` / `cf:deploy` | Cloudflare Workers build / local workerd preview / deploy |
| `npm run icons` | regenerate the logo PNGs |

## Project layout
```
app/            pages (council, mesh, affiliates, earnings, vault, pipelines, p/[username]) + api/ routes
components/     UI (cards, vote chips, final answer, charts, tables, logo)
lib/            pure logic: council, money, mesh, affiliates, vault, router, imageRouter, pipeline, redact; db + api plumbing
tests/          node:test suites for the money math, router, redaction, council, mesh
council/        KAI's own Council sessions (dogfooding)
docs/           DEPLOY.md (the private spec pack stays out of the repo)
public/         PWA manifest, service worker, icons, logo
supabase-schema.sql
```

## Where this build differs from the spec pack (on purpose)
- **Next.js 15**, not 14 — OpenNext Cloudflare requires ≥ 15.5.
- **Claude Pro shown as $20** (note: billed ₹1,999/mo via Apple).
- **Plan is a variable, not a lock.** Each Mesh row carries plan, model, price + currency and capabilities (`image_capability`, `thinking_images`, `ads`, `deep_research`). The image router and Council card read those fields, never the plan name. ChatGPT reference defaults (Free / Go / Plus / Pro) prefill a new row and stay editable. The seeded ChatGPT Go row is ₹399 — on the ₹0 promo, edit it to 0 and the total becomes $39.99.
- **Affiliate links are not hardcoded** — they live in each user's data (spec 11). Seeded programs have blank links.
- **Two extra tables**: `images` and `publish_queue`, needed by Generate Images and the publish queue.
- **Connectors are constants**, not a table; Meta Graph is marked not connected until you add your own app.
- **Custom Builder is rule-based** (no model call) so it works offline and at $0. Swap in an LLM later.
- **Finalize requires ≥ 2 cards and every card voted** so the dissent log is never empty by accident.
- **Default Master Context is a fill-in template.** Your real context lives only in your own Vault, never in the repo.
- Reinvest default 50/30/20 (reinvest / save / cash out), editable.

## 60-second demo video script
| Time | Shot | Voice-over |
|---|---|---|
| 0–5s | Phone home screen, tap KAI icon | "Four AI subscriptions. One Council." |
| 5–15s | Council: type a question, pick goal Build, tap Ask | "Ask once." |
| 15–25s | Copy prompts to each seat; DeepSeek shows "Redacted 3 items" | "Free models get a redacted prompt — they may train on it." |
| 25–35s | Paste answers; vote Agree, Agree, Dissent + reason | "They vote. Dissent needs a reason, and it's kept." |
| 35–42s | Suggest final → Final Answer → Save to Vault | "You approve the final. It's saved with sources and an audit log." |
| 42–50s | Earnings: Earned $189.05, Received "Nothing disbursed yet", Reinvest locked | "Earned isn't received. Reinvest unlocks when real money lands." |
| 50–56s | Pipelines: YouTube link without captions → blocked with reason | "No scraping. No guessing. No auto-posting." |
| 56–60s | Logo + "MIT · $0 · github.com/Kai8karma/KAI" | "KAI. Built with its own Council." |

## Acceptance checklist
- [x] Seed: Mesh $39.99 + ₹399 (currencies separate) · Earned $189.05 · Received $0 ("Nothing disbursed yet") · Pending $189.05 · Cashout Ready $0 · Reinvest locked
- [x] Council manual flow: create → paste ≥ 2 answers → vote (dissent needs reason) → finalize writes dissent log + audit log → Save to Vault
- [x] Redaction preview before any free-tier send; server re-redacts
- [x] Mark Received needs date + method + amount; cannot exceed earned; revert writes a reversal row
- [x] Pipeline A with a caption-less YouTube link → Retrieve **blocked** with reason
- [x] Image router is capability-based: Thinking images → ChatGPT Thinking; images more+ → ChatGPT standard; limited → Gemini; consistent subject → Gemini
- [x] Publish queue only advances on a tap; nothing posts
- [x] Public profile `/p/<username>` shows no earnings
- [x] 390px: no horizontal scroll, 44px targets
- [x] Offline: Vault + Council history readable
- [x] `npm run build` (Vercel) and `npm run cf:build` (Cloudflare) both pass

## Contributing · Security · License
[CONTRIBUTING.md](CONTRIBUTING.md) (Council-driven development, good first issues) · [SECURITY.md](SECURITY.md) (private advisories, fail-closed scope) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

MIT — use it, fork it, sell it, self-host it. See [LICENSE](LICENSE).
