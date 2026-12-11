-- Chalo sync: one row per person, holding their whole plan as JSON.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create table if not exists public.plans (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  saved_at timestamptz not null default now()
);

-- Signed-in people may use the table at all (newer projects don't grant this
-- by default); which rows they can touch is up to the policies below. The
-- anon role gets nothing.
grant select, insert, update on public.plans to authenticated;
revoke all on public.plans from anon;

-- Row-level security: the public (anon) key the site ships with can do
-- nothing here on its own. A signed-in person can read and write only
-- their own row.
alter table public.plans enable row level security;

drop policy if exists "read own plan" on public.plans;
create policy "read own plan" on public.plans
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "add own plan" on public.plans;
create policy "add own plan" on public.plans
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "change own plan" on public.plans;
create policy "change own plan" on public.plans
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
