-- Run this SQL once in your Supabase project: SQL Editor -> New Query -> Run

create table if not exists public.swipes (
  week_start text not null,
  from_agent text not null,
  to_agent text not null,
  action text not null check (action in ('like', 'pass')),
  updated_at timestamptz not null default now(),
  auto boolean not null default false,
  primary key (week_start, from_agent, to_agent)
);

create table if not exists public.matches (
  week_start text not null,
  mentor text not null,
  mentee text not null,
  slot text not null default '',
  updated_at timestamptz not null default now(),
  sheet_status text check (sheet_status in ('pending', 'sent', 'error', 'skipped')),
  sheet_synced_at timestamptz,
  sheet_error text,
  calendar_event_id text,
  primary key (week_start, mentor, mentee)
);

create table if not exists public.missions (
  week_start text not null,
  pair_key text not null,
  mission_idx integer not null,
  done boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (week_start, pair_key, mission_idx)
);

create table if not exists public.feedbacks (
  week_start text not null,
  mentor text not null,
  mentee text not null,
  slot text not null default '',
  feedback text not null default '',
  updated_at timestamptz not null default now(),
  primary key (week_start, mentor, mentee)
);

create table if not exists public.hub_settings (
  id text primary key,
  settings jsonb not null,
  sheet_sync jsonb not null,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security and allow public/anon app access
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.missions enable row level security;
alter table public.feedbacks enable row level security;
alter table public.hub_settings enable row level security;

drop policy if exists "Allow anon all swipes" on public.swipes;
create policy "Allow anon all swipes" on public.swipes for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon all matches" on public.matches;
create policy "Allow anon all matches" on public.matches for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon all missions" on public.missions;
create policy "Allow anon all missions" on public.missions for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon all feedbacks" on public.feedbacks;
create policy "Allow anon all feedbacks" on public.feedbacks for all to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon all hub_settings" on public.hub_settings;
create policy "Allow anon all hub_settings" on public.hub_settings for all to anon, authenticated using (true) with check (true);

-- Enable Realtime updates across browsers/devices
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'swipes') then
    alter publication supabase_realtime add table public.swipes;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'matches') then
    alter publication supabase_realtime add table public.matches;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'missions') then
    alter publication supabase_realtime add table public.missions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'feedbacks') then
    alter publication supabase_realtime add table public.feedbacks;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_settings') then
    alter publication supabase_realtime add table public.hub_settings;
  end if;
end $$;
