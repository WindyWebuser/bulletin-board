-- BeNear: medicines, meals and events, plus today's medicine check-offs.
-- Run once: Supabase → SQL Editor → New query → paste this → Run.
-- Safe to run more than once. It also switches on deleting (same as
-- add-delete.sql), so this one file is all an existing project needs.
--
-- PROTOTYPE SECURITY: like photos, anyone with the app's public key can read
-- and change these rows. The family code works as a shared room name.
-- Add Supabase Auth before using this with real families.

-- 1. The care schedule: one row per medicine, meal or event
create table if not exists public.schedule_items (
  id          uuid primary key default gen_random_uuid(),
  family_code text not null,
  kind        text not null check (kind in ('med', 'meal', 'event')),
  title       text not null,
  detail      text default '',                 -- dosage for medicines, a note for meals and events
  at_time     text not null check (at_time ~ '^[0-2][0-9]:[0-5][0-9]$'),  -- "08:30" (24h)
  on_date     date,                            -- events only; medicines and meals repeat daily
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists schedule_items_family on public.schedule_items (family_code);

-- 2. "Taken" ticks from the frame's Today's Meds screen (one per medicine per day)
create table if not exists public.med_checks (
  id          uuid primary key default gen_random_uuid(),
  family_code text not null,
  item_id     uuid not null references public.schedule_items (id) on delete cascade,
  day         text not null,                   -- "2026-12-15" on the frame's clock
  taken_by    text,
  taken_at    timestamptz not null default now(),
  unique (item_id, day)
);
create index if not exists med_checks_family_day on public.med_checks (family_code, day);

-- 3. Prototype access rules (same idea as the posts table)
alter table public.schedule_items enable row level security;
alter table public.med_checks enable row level security;

drop policy if exists "prototype read"   on public.schedule_items;
drop policy if exists "prototype insert" on public.schedule_items;
drop policy if exists "prototype update" on public.schedule_items;
drop policy if exists "prototype delete" on public.schedule_items;
create policy "prototype read"   on public.schedule_items for select to anon using (true);
create policy "prototype insert" on public.schedule_items for insert to anon with check (true);
create policy "prototype update" on public.schedule_items for update to anon using (true) with check (true);
create policy "prototype delete" on public.schedule_items for delete to anon using (true);

drop policy if exists "prototype read"   on public.med_checks;
drop policy if exists "prototype insert" on public.med_checks;
drop policy if exists "prototype update" on public.med_checks;
drop policy if exists "prototype delete" on public.med_checks;
create policy "prototype read"   on public.med_checks for select to anon using (true);
create policy "prototype insert" on public.med_checks for insert to anon with check (true);
create policy "prototype update" on public.med_checks for update to anon using (true) with check (true);
create policy "prototype delete" on public.med_checks for delete to anon using (true);

-- 4. Live updates: the frame and phones refresh instantly
do $$ begin
  alter publication supabase_realtime add table public.schedule_items;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.med_checks;
exception when duplicate_object then null; end $$;

-- 5. Deleting photo posts and their files (same as add-delete.sql)
drop policy if exists "prototype delete" on public.posts;
create policy "prototype delete" on public.posts for delete to anon using (true);
drop policy if exists "prototype photo read" on storage.objects;
create policy "prototype photo read" on storage.objects
  for select to anon using (bucket_id = 'photos');
drop policy if exists "prototype photo delete" on storage.objects;
create policy "prototype photo delete" on storage.objects
  for delete to anon using (bucket_id = 'photos');
