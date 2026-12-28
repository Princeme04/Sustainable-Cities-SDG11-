alter table public.report_reactions
  drop constraint if exists report_reactions_reaction_check;

update public.report_reactions
set reaction = case reaction
  when 'appreciate' then 'like'
  when 'confirm' then 'dislike'
  else reaction
end;

delete from public.report_reactions as existing
using public.report_reactions as duplicate
where existing.report_id = duplicate.report_id
  and existing.user_id = duplicate.user_id
  and existing.reaction = 'dislike'
  and duplicate.reaction = 'like';

alter table public.report_reactions
  drop constraint if exists report_reactions_reaction_check;
alter table public.report_reactions
  add constraint report_reactions_reaction_check
  check (reaction in ('like', 'dislike'));

create unique index if not exists report_reactions_one_vote_per_user_idx
  on public.report_reactions (report_id, user_id);

drop function if exists public.get_report_reaction_summary(text);

create function public.get_report_reaction_summary(p_report_id text)
returns table (likes bigint, dislikes bigint, did_like boolean, did_dislike boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where r.reaction = 'like'),
    count(*) filter (where r.reaction = 'dislike'),
    coalesce(bool_or(r.reaction = 'like' and r.user_id = (select auth.uid())), false),
    coalesce(bool_or(r.reaction = 'dislike' and r.user_id = (select auth.uid())), false)
  from public.report_reactions as r
  where r.report_id = p_report_id;
$$;

create table if not exists public.push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, expo_push_token)
);

alter table public.push_tokens enable row level security;
revoke all on table public.push_tokens from anon, authenticated;
grant insert, update, delete on table public.push_tokens to authenticated;

drop policy if exists "Users manage their own push tokens" on public.push_tokens;
create policy "Users manage their own push tokens"
  on public.push_tokens for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
