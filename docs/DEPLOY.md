# Deploy KAI — $0

## 1. Supabase (database + magic-link auth)
1. Create a free project at supabase.com.
2. SQL Editor → paste [`supabase-schema.sql`](../supabase-schema.sql) → Run. Creates every table with RLS on.
3. Authentication → URL Configuration → add your site URL (and `http://localhost:3000`) to Redirect URLs.
4. Settings → API → copy **Project URL** and **anon public key** into `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## 2a. Cloudflare Workers (production)
```bash
cp .env.example .env.local   # fill the two NEXT_PUBLIC_ vars (needed at build time)
npx wrangler login
npm run cf:deploy
npx wrangler secret put OPENROUTER_API_KEY   # optional: paid + free seats
npx wrangler secret put GROQ_API_KEY         # optional free fallbacks (see README "Free model fallbacks"): also CEREBRAS_API_KEY, GEMINI_API_KEY, SAMBANOVA_API_KEY, HF_TOKEN, NVIDIA_API_KEY, MISTRAL_API_KEY
# Workers AI needs no key: auto mode works on Cloudflare with no secrets at all.
npx wrangler secret put CRON_SECRET
npx wrangler secret put ALLOWED_EMAIL        # optional single-user lock
```
Or connect the repo in Cloudflare → Workers & Pages → Create → Import repository, build command `npm run cf:build`, deploy command `npx wrangler deploy`.

## 2b. Vercel Hobby (demo)
Use the Deploy button in the README, or `npx vercel`. Add the same env vars in Project → Settings → Environment Variables.
For a public **no-login demo**, leave Supabase blank and set `ALLOW_DEMO_MODE=true` — data is a throwaway JSON file and resets on every cold start. Never use demo mode for real data.

## 3. Keepalive (Supabase pauses after 7 idle days)
Set repo secrets `APP_URL` and `CRON_SECRET`; `.github/workflows/keepalive.yml` pings `/api/cron/keepalive` every 6 days.
Alternative: Upstash QStash → Schedules → `0 9 */6 * *` → GET `<APP_URL>/api/cron/keepalive` with header `Authorization: Bearer <CRON_SECRET>`.

## 4. Backup (optional)
Free Neon project → set `SUPABASE_DB_URL` + `NEON_DATABASE_URL` repo secrets → `.github/workflows/backup.yml` dumps weekly.

## 5. Install on your phone
Open the site → Share → **Add to Home Screen** (iOS) / **Install app** (Android). Vault and Council history stay readable offline.
