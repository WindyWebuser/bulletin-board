-- Lets the apps delete posts and their photo files (run once).
-- Supabase → SQL Editor → New query → paste this → Run.
-- Safe to run more than once.
--
-- PROTOTYPE SECURITY: like reading and posting, anyone with the app's public
-- key can delete. The apps only show "Delete" on your own posts, but the
-- database itself doesn't check who you are. Add Supabase Auth before using
-- this with real families.

-- 1. Delete rows from the posts table
drop policy if exists "prototype delete" on public.posts;
create policy "prototype delete" on public.posts for delete to anon using (true);

-- 2. Delete photo files from the "photos" bucket
--    (Storage needs both read and delete permission to remove a file.)
drop policy if exists "prototype photo read" on storage.objects;
create policy "prototype photo read" on storage.objects
  for select to anon using (bucket_id = 'photos');

drop policy if exists "prototype photo delete" on storage.objects;
create policy "prototype photo delete" on storage.objects
  for delete to anon using (bucket_id = 'photos');
