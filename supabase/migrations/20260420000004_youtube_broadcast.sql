-- ── user_connected_accounts ──────────────────────────────────────────────────
-- Stores OAuth tokens for connected external accounts (YouTube etc.).
-- Tokens are stored as AES-256-GCM ciphertext (base64-encoded) — never plaintext.

create table public.user_connected_accounts (
  id            uuid        default gen_random_uuid() primary key,
  user_id       uuid        references auth.users(id) on delete cascade not null,
  platform      text        not null check (platform in ('youtube')),
  oauth_token   text        not null,
  refresh_token text,
  account_name  text        not null,
  account_avatar text,
  expires_at    timestamptz,
  created_at    timestamptz default now() not null,
  unique (user_id, platform, account_name)
);

alter table public.user_connected_accounts enable row level security;

create policy "connected_accounts: select own"
  on public.user_connected_accounts for select
  using (auth.uid() = user_id);

create policy "connected_accounts: insert own"
  on public.user_connected_accounts for insert
  with check (auth.uid() = user_id);

create policy "connected_accounts: update own"
  on public.user_connected_accounts for update
  using (auth.uid() = user_id);

create policy "connected_accounts: delete own"
  on public.user_connected_accounts for delete
  using (auth.uid() = user_id);

create index on public.user_connected_accounts (user_id);

-- ── match_streams additions ───────────────────────────────────────────────────
-- Add YouTube broadcast metadata columns (nullable for pre-existing rows).

alter table public.match_streams
  add column platform_broadcast_id text,
  add column platform_stream_key   text,
  add column account_avatar        text;

-- ── saved_matches additions ───────────────────────────────────────────────────
-- fmv_match_id links placeholder rows (created when broadcasting an unplayed
-- FMV match) back to the federation's numeric match ID so the tracker can
-- claim ownership when it later auto-saves the finished match.

alter table public.saved_matches
  add column fmv_match_id text;

create unique index on public.saved_matches (fmv_match_id) where fmv_match_id is not null;
create index on public.saved_matches (fmv_match_id);
