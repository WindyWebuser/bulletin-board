-- BeNear prototype schema (photos). Paste into Supabase → SQL Editor → Run.
-- Then also run add-benear.sql for medicines, meals, events and check-offs.
-- PROTOTYPE SECURITY: anyone with the anon key can read/insert posts.
-- The "family code" acts as a shared room name. Fine for a class demo,
-- add real sign-in (Supabase Auth) before using with real families.

create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  family_code text not null,
  kind        text not null default 'photo' check (kind in ('photo', 'prompt')),
  role        text not null check (role in ('elder', 'family')),
  author      text,
  caption     text default '',
  main_path   text,
  selfie_path text,
  late        boolean default false,
  created_at  timestamptz not null default now()
);
create index if not exists posts_family_time on public.posts (family_code, created_at desc);

alter table public.posts enable row level security;
drop policy if exists "prototype read" on public.posts;
drop policy if exists "prototype insert" on public.posts;
drop policy if exists "prototype delete" on public.posts;
create policy "prototype read"   on public.posts for select to anon using (true);
create policy "prototype insert" on public.posts for insert to anon with check (true);
create policy "prototype delete" on public.posts for delete to anon using (true);

-- Live updates (frame and phones refresh instantly)
do $$ begin
  alter publication supabase_realtime add table public.posts;
exception when duplicate_object then null; end $$;

-- Photo storage: public bucket so <img> tags can load photos directly
insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do update set public = true;

drop policy if exists "prototype photo upload" on storage.objects;
create policy "prototype photo upload" on storage.objects
  for insert to anon with check (bucket_id = 'photos');

-- Deleting photo files needs read + delete on the bucket's objects
drop policy if exists "prototype photo read" on storage.objects;
create policy "prototype photo read" on storage.objects
  for select to anon using (bucket_id = 'photos');
drop policy if exists "prototype photo delete" on storage.objects;
create policy "prototype photo delete" on storage.objects
  for delete to anon using (bucket_id = 'photos');
