-- KAI · Council Mesh — Supabase schema (v3 data model, docs/spec/MASTER-PROMPT.md)
-- Run once in Supabase → SQL Editor. Idempotent (safe to re-run).
--
-- Tables from the spec: users, subscriptions, council_sessions, council_cards, affiliates,
-- earnings, vault_items, pipelines, pipeline_runs, audit_logs.
-- Extra tables (needed by spec features): images (image router output), publish_queue.
-- Extra columns are documented inline. RLS: own rows only, on every table.
-- Seed rows are written by the app on first sign-in (they need your user id).

create extension if not exists pgcrypto;

-- ---------- users (profile) ----------
create table if not exists users (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  username text unique check (username is null or username ~ '^[a-z0-9_-]{2,32}$'),
  bio text not null default '',
  links jsonb not null default '[]',
  photo text check (photo is null or (photo like 'data:image/%' and length(photo) < 300000)),
  profile_public boolean not null default false,
  ai_budget numeric not null default 200,
  created_at timestamptz not null default now()
);

-- ---------- subscriptions (Mesh) ----------
create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('AI','Tool','Infra')),
  cost_monthly numeric not null default 0 check (cost_monthly >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'), -- never converted; totals are per currency
  plan text not null default '',          -- free-form plan name (Free / Go / Plus / Pro / ...)
  model text not null default '',         -- e.g. GPT-6 Luna
  image_capability text not null default 'none' check (image_capability in ('none','limited','more','more_complex','unlimited')),
  thinking_images boolean not null default false,
  ads boolean not null default false,
  deep_research boolean not null default false,
  status text not null check (status in ('Active','Trial','Cancelled')),
  value_score int not null default 3 check (value_score between 1 and 5),
  duplicate_of uuid references subscriptions(id) on delete set null,
  last_used date,
  jobs text not null default '',          -- extra: duplicate detector input
  client_pays boolean not null default false, -- extra: "client pays for their stack"
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- vault ----------
create table if not exists vault_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  type text not null check (type in ('master_context','brief','prompt','pipeline','research')),
  content text not null,
  tags text[] not null default '{}',
  source_link text,
  council_session_id uuid,
  model_tag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- council ----------
create table if not exists council_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  question text not null,
  link text,
  goal text not null default 'Research' check (goal in ('Repurpose','Research','Build','Publish')),
  master_context_id uuid references vault_items(id) on delete set null,
  prompt_version text not null default 'v1',
  status text not null default 'open' check (status in ('open','finalized','no_consensus')),
  final_answer jsonb,          -- { title, summary, risks, next_steps, sources[] }
  draft_final jsonb,           -- auto mode: synthesizer draft, human still finalizes
  repo text,                   -- target GitHub repo owner/name
  tier text not null default 'standard' check (tier in ('standard','max')),
  outcome text check (outcome in ('worked','failed')),  -- RSI: set after the fact
  agent_run jsonb,             -- last agent dispatch { status, at, url }
  embedding real[],            -- Workers AI bge-m3 vector of question + final answer (memory recall)
  dissent_log text not null default '',
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);
alter table council_sessions add column if not exists draft_final jsonb;
alter table council_sessions add column if not exists repo text;
alter table council_sessions add column if not exists tier text not null default 'standard' check (tier in ('standard','max'));
alter table council_sessions add column if not exists outcome text check (outcome in ('worked','failed'));
alter table council_sessions add column if not exists agent_run jsonb;
alter table council_sessions add column if not exists embedding real[];
alter table vault_items drop constraint if exists vault_items_council_fk;
alter table vault_items add constraint vault_items_council_fk foreign key (council_session_id) references council_sessions(id) on delete set null;

create table if not exists council_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null references council_sessions(id) on delete cascade,
  model text not null,
  answer text not null,
  confidence int not null default 50 check (confidence between 0 and 100),
  vote text check (vote in ('Agree','Partial','Dissent')),
  dissent_reason text not null default '',
  sources text[] not null default '{}',
  mode text not null default 'manual' check (mode in ('manual','api')),
  prompt_version text not null default 'v1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dissent_needs_reason check (vote is distinct from 'Dissent' or length(trim(dissent_reason)) > 0)
);

-- ---------- affiliates + earnings ----------
create table if not exists affiliates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  program text not null,
  platform text not null default '',
  link text not null default '',
  clicks int not null default 0,
  signups int not null default 0,
  referrals int,
  revenue_attributed numeric,
  earned numeric not null default 0 check (earned >= 0),
  pending numeric,
  paid_in_dashboard numeric,          -- a dashboard label, NOT money received
  received numeric not null default 0 check (received >= 0), -- only via Mark Received
  payout_method text,
  threshold numeric,
  next_payout date,
  blocker text,
  next_action text not null default '',
  status text not null default 'Active' check (status in ('Active','Pending','Dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists earnings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  program_id uuid not null references affiliates(id) on delete cascade,
  amount numeric not null,
  type text not null check (type in ('earned','received')),
  date date not null,
  method text,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint received_needs_method check (type <> 'received' or (method is not null and length(trim(method)) > 0))
);

-- ---------- pipelines ----------
create table if not exists pipelines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('repurpose','research','build','custom')),
  steps_json jsonb not null,
  status text not null default 'active' check (status in ('active','draft')),
  last_run timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pipeline_id uuid not null references pipelines(id) on delete cascade,
  input_link text,
  output_json jsonb not null default '{}',
  status text not null default 'running' check (status in ('running','blocked','done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- extra: image router output + publish queue ----------
create table if not exists images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  prompt text not null,
  need text not null,
  model text not null,
  output_url text not null default '',
  license_note text not null default '',
  council_session_id uuid references council_sessions(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists publish_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  kind text not null,
  content text not null default '',
  status text not null default 'Draft' check (status in ('Draft','Approved','Scheduled','Published')),
  affiliate_link text,
  source text not null default 'manual' check (source in ('council','pipeline','manual')),
  source_id uuid,
  scheduled_for timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- audit ----------
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  action text not null,
  payload_json jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists audit_logs_one_seed on audit_logs(user_id) where action = 'seed';

-- Knowledge graph: decision ↔ topic / source / repo / seat edges, written on finalize, read for recall.
create table if not exists kg_edges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  src_kind text not null,
  src text not null,
  rel text not null,
  dst_kind text not null,
  dst text not null,
  session_id uuid not null references council_sessions(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists kg_edges_dst_idx on kg_edges(dst);
create index if not exists kg_edges_session_idx on kg_edges(session_id);

-- Roadmap pipeline: ROADMAP.md items → one Council each → agent draft PR (code) or plan (human).
create table if not exists roadmap_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  repo text not null,
  phase text not null,
  title text not null,
  detail text not null default '',
  kind text not null default 'code' check (kind in ('code','human')),
  status text not null default 'todo' check (status in ('todo','council','building','review','done')),
  position int not null default 0,
  session_id uuid references council_sessions(id) on delete set null,
  pr_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists roadmap_items_repo_idx on roadmap_items(repo, position);

-- News & papers: free feeds (arXiv, Hugging Face, lab blogs, HN), with "can I ship it?" digests.
create table if not exists news_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null,
  kind text not null check (kind in ('news','paper','model')),
  title text not null,
  url text not null,
  summary text not null default '',
  published_at timestamptz,
  topics text[] not null default '{}',
  code_url text,
  score real not null default 0,
  digest jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);
create index if not exists news_items_published_idx on news_items(published_at desc);

-- ---------- Row Level Security ----------
alter table users enable row level security;
drop policy if exists own_profile on users;
create policy own_profile on users for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['subscriptions','vault_items','council_sessions','council_cards','affiliates','earnings',
                           'pipelines','pipeline_runs','images','publish_queue','audit_logs','kg_edges','roadmap_items','news_items']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists own_rows on %I', t);
    execute format('create policy own_rows on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create index if not exists %I on %I(user_id)', t || '_user_idx', t);
  end loop;
end $$;

-- Audit log is append-only.
drop policy if exists own_rows on audit_logs;
drop policy if exists audit_select on audit_logs;
drop policy if exists audit_insert on audit_logs;
create policy audit_select on audit_logs for select to authenticated using (user_id = auth.uid());
create policy audit_insert on audit_logs for insert to authenticated with check (user_id = auth.uid());

-- ---------- Public partnership profile (/p/<username>) ----------
-- Exposes ONLY safe fields: name, bio, links, photo, program names + links. Never earnings.
-- Supabase advisor flags anon SECURITY DEFINER here: intentional, this powers the public page.
create or replace function public_profile(uname text)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
    'display_name', u.display_name,
    'username', u.username,
    'bio', u.bio,
    'links', u.links,
    'photo', u.photo,
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object('program', a.program, 'link', a.link) order by a.program)
      from affiliates a
      where a.user_id = u.id and a.status = 'Active' and a.link <> ''
    ), '[]'::jsonb)
  )
  from users u
  where u.username = lower(uname) and u.profile_public = true
$$;
revoke all on function public_profile(text) from public;
grant execute on function public_profile(text) to anon, authenticated;

-- ---------- Keep-alive (cron pings this so the free project doesn't pause) ----------
create or replace function keepalive() returns timestamptz language sql stable set search_path = '' as $$ select now() $$;
grant execute on function keepalive() to anon, authenticated;
