# KAI as a superagent

KAI decides with a Council, remembers what it decided, learns which models are right, and hands
finalized plans to a coding agent that opens **draft** PRs. You approve at two points: you finalize
the decision, and you merge the PR. Nothing posts, pays, or merges by itself.

```
Ask (+ repo, Standard/Max)
  → seats answer in parallel (OpenRouter)      ← repo context: README, files, issues, commits
                                               ← memory: related past decisions + their outcomes
  → synthesizer drafts the answer, suggests votes
  → YOU finalize                               → knowledge graph (topics, sources, repo, seat votes)
  → "Send to agent" → repo's kai-agent workflow → Claude Code → draft PR → YOU merge
  → later: "Did it work?"                      → seat scores → router asks proven seats first
```

## Pieces

| Piece | Where | Needs |
|---|---|---|
| Auto council | `app/api/council/auto` | `OPENROUTER_API_KEY` (Cloudflare secret) |
| Max tier | `SEAT_API_MODELS_MAX` in `lib/council.ts` | same key; ~10× cost |
| Repo context | `lib/github.ts`, `lib/repo.ts` | nothing for public repos; `KAI_GITHUB_TOKEN` for private |
| Knowledge graph | `lib/graph.ts`, table `kg_edges` | — (written on finalize) |
| RSI data loop | `lib/calibration.ts`, `/api/council/outcome` | you marking outcomes |
| Executor | `/api/agent/dispatch` → `templates/kai-agent.yml` | `KAI_GITHUB_TOKEN` + workflow + Claude secret in the target repo |
| RSI code loop | `.github/workflows/kai-agent.yml` in this repo | ask a Council with repo `Kai8karma/KAI` |

## Set up the agent on a repo

1. **KAI side (once):** create a fine-grained GitHub token limited to the repos KAI may act on,
   with *Actions: read & write*, *Contents: read*, *Issues: read*, *Metadata: read*. Then:
   `npx wrangler secret put KAI_GITHUB_TOKEN`
2. **Each target repo:**
   - copy `templates/kai-agent.yml` to `.github/workflows/kai-agent.yml`;
   - add secret `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`, uses your Claude Pro/Max plan)
     or `ANTHROPIC_API_KEY`;
   - Settings → Actions → General → enable *Allow GitHub Actions to create and approve pull requests*.
3. Ask a Council with that repo, finalize, tap **Send to agent → draft PR**.

PRs opened by the Actions token do not trigger other workflows; push a commit or re-run checks before merging.

## Roadmap pipeline (Pipelines → D · Roadmap)

1. Enter a repo and **Import**: `ROADMAP.md` bullets become items (phase, title, detail). Re-import only adds new items.
2. Items about money, people or partners (sponsors, bounties, ₹/$ amounts, hiring, legal) are **human · plan only**;
   everything else is **code → draft PR**.
3. **Check progress** (also runs when the board opens) reads each item's Council and the agent's PRs
   (`KAI agent: COUNCIL-…`): open PR → *In review*, merged → *Done*. When nothing is in Council or building,
   the next to-do item's Council is opened. It spends money only when you open it and auto mode runs.
4. Per item you still finalize the plan and merge the PR; *Mark done* closes human items.

## RSI: how KAI improves itself

- **Data loop:** after a decision plays out, mark it *Worked* or *Didn't*. A seat is right if it agreed
  with what worked or dissented from what failed. Scores are Laplace-smoothed; the ask router puts
  proven seats first, and failed decisions are recalled as "do not repeat blindly".
- **Code loop:** KAI's own repo has the agent workflow. Ask "what should KAI improve next?" with repo
  `Kai8karma/KAI`; the finalized plan becomes a draft PR against KAI itself. CI and your review gate it.

## Free tools

| Tool | What it adds | Key |
|---|---|---|
| Wikipedia (REST search) | background + entity facts | none |
| OpenAlex, Crossref, arXiv | scholarly papers, DOIs, preprints for claims/research/math questions | none (`OPENALEX_API_KEY`, free, avoids OpenAlex rate limits) |
| Internet Archive (Wayback) | checks cited links have an archived copy before the synthesizer weighs them | none |
| Gemma 4 31B, Nemotron 3.5 Super VL | two more $0 seats (VL reads images) | OpenRouter key |
| Workers AI `@cf/baai/bge-m3` | multilingual embeddings: memory recalls decisions by meaning, not just keywords | `ai` binding in wrangler.jsonc, free daily allowance |

Tools run in parallel, time-boxed to 8s, and fail soft; the council reports which ones answered.

## Limits (honest)

- KAI itself never runs code; GitHub Actions does.
- Consumer Ultra/Pro plans can't be used from KAI's server. The one sanctioned bridge is
  `CLAUDE_CODE_OAUTH_TOKEN` inside GitHub Actions. Max tier uses the same flagship models via API.
- Meaning recall needs Workers AI (Cloudflare deploys). Demo/Vercel fall back to keyword recall.
