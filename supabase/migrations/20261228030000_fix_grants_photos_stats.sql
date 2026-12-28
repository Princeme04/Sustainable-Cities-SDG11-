-- Fix permissions for report_reactions and push_tokens, enable shared report photos,
-- link reports to auth users, and expose personal profile stats RPC.

-- 1. Allow authenticated users to update/upsert their own report reactions.
grant select, insert, update, delete on table public.report_reactions to authenticated;

drop policy if exists "Users can update their own report reactions" on public.report_reactions;
create policy "Users can update their own report reactions"
  on public.report_reactions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. Allow authenticated users to read/upsert/delete their own push tokens (fixes 403).
grant select, insert, update, delete on table public.push_tokens to authenticated;

-- 3. Add optional photo_url and author user_id columns to public.reports.
alter table public.reports
  add column if not exists photo_url text;

alter table public.reports
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists reports_user_id_idx on public.reports (user_id);

-- 4. Create public storage bucket for report evidence photos.
insert into storage.buckets (id, name, public)
values ('report-photos', 'report-photos', true)
on conflict (id) do nothing;

drop policy if exists "Public can view report photos" on storage.objects;
create policy "Public can view report photos"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'report-photos');

drop policy if exists "Reporters can upload report photos" on storage.objects;
create policy "Reporters can upload report photos"
  on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'report-photos');

drop policy if exists "Reporters can update report photos" on storage.objects;
create policy "Reporters can update report photos"
  on storage.objects for update to anon, authenticated
  using (bucket_id = 'report-photos')
  with check (bucket_id = 'report-photos');

-- 5. Personal profile statistics RPC (distinct metrics: reports created, likes received).
drop function if exists public.get_user_profile_stats();

create function public.get_user_profile_stats()
returns table (reports_count bigint, likes_received bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from public.reports as r where r.user_id = (select auth.uid())),
    (
      select count(*)
      from public.report_reactions as rr
      join public.reports as r on r.id = rr.report_id
      where r.user_id = (select auth.uid())
        and rr.reaction = 'like'
    );
$$;

revoke all on function public.get_user_profile_stats() from public;
grant execute on function public.get_user_profile_stats() to authenticated;
