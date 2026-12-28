-- Migration: fix_grants_photos_stats
-- Idempotent follow-up migration for reports photo/author metadata,
-- reaction/push_token permissions, storage policies, and profile stats RPC.

-- ---------------------------------------------------------------------------
-- 1. Reports: photo URL, author link, length guard, and author index
-- ---------------------------------------------------------------------------
alter table public.reports
  add column if not exists photo_url text;

alter table public.reports
  add column if not exists user_id uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'reports_photo_url_length_check'
      and conrelid = 'public.reports'::regclass
  ) then
    alter table public.reports
      add constraint reports_photo_url_length_check
      check (photo_url is null or char_length(photo_url) <= 2048);
  end if;
end
$$;

create index if not exists reports_user_id_idx
  on public.reports (user_id);

-- ---------------------------------------------------------------------------
-- 2. Report reactions: grants, UPDATE policy for upsert, and RPC execute scope
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.report_reactions to authenticated;

drop policy if exists "Users can update their own report reactions" on public.report_reactions;
create policy "Users can update their own report reactions"
  on public.report_reactions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on function public.get_report_reaction_summary(text) from public;
grant execute on function public.get_report_reaction_summary(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Push tokens: allow SELECT/INSERT/UPDATE/DELETE for upsert (fixes 403)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.push_tokens to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Storage: public report-photos bucket (5 MB, images only) & RLS policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-photos',
  'report-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view report photos" on storage.objects;
create policy "Public can view report photos"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'report-photos');

drop policy if exists "Reporters can upload report photos" on storage.objects;
create policy "Reporters can upload report photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos');

drop policy if exists "Reporters can update report photos" on storage.objects;
create policy "Reporters can update report photos"
  on storage.objects for update to authenticated
  using (bucket_id = 'report-photos')
  with check (bucket_id = 'report-photos');

-- ---------------------------------------------------------------------------
-- 5. Profile stats RPC: reports created, likes received, timestamps for streak
-- ---------------------------------------------------------------------------
drop function if exists public.get_user_profile_stats();

create function public.get_user_profile_stats()
returns table (
  reports_count bigint,
  likes_received bigint,
  report_timestamps timestamptz[]
)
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
    ),
    coalesce(
      (
        select array_agg(r.reported_at order by r.reported_at desc)
        from public.reports as r
        where r.user_id = (select auth.uid())
      ),
      array[]::timestamptz[]
    );
$$;

revoke all on function public.get_user_profile_stats() from public;
grant execute on function public.get_user_profile_stats() to authenticated;
