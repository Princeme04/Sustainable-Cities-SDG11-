create table if not exists public.report_reactions (
  report_id text not null references public.reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('appreciate', 'confirm')),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id, reaction)
);

create index if not exists report_reactions_report_id_idx
  on public.report_reactions (report_id);

alter table public.report_reactions enable row level security;
revoke all on table public.report_reactions from anon, authenticated;
grant select, insert, delete on table public.report_reactions to authenticated;

drop policy if exists "Users can read their own report reactions" on public.report_reactions;
create policy "Users can read their own report reactions"
  on public.report_reactions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can react to reports as themselves" on public.report_reactions;
create policy "Users can react to reports as themselves"
  on public.report_reactions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own report reactions" on public.report_reactions;
create policy "Users can remove their own report reactions"
  on public.report_reactions for delete to authenticated
  using ((select auth.uid()) = user_id);

drop function if exists public.get_report_reaction_summary(text);

create function public.get_report_reaction_summary(p_report_id text)
returns table (
  appreciations bigint,
  confirmations bigint,
  did_appreciate boolean,
  did_confirm boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where r.reaction = 'appreciate'),
    count(*) filter (where r.reaction = 'confirm'),
    coalesce(bool_or(r.reaction = 'appreciate' and r.user_id = (select auth.uid())), false),
    coalesce(bool_or(r.reaction = 'confirm' and r.user_id = (select auth.uid())), false)
  from public.report_reactions as r
  where r.report_id = p_report_id;
$$;

revoke all on function public.get_report_reaction_summary(text) from public;
grant execute on function public.get_report_reaction_summary(text) to anon, authenticated;
