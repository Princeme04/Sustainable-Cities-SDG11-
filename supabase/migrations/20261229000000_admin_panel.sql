-- Migration: admin_panel
-- Adds server-authorized Admin Panel tables, initial admin seed (zia@gmail.com),
-- audit logging, and SECURITY DEFINER RPCs for full CRUD over reports and users.

-- ---------------------------------------------------------------------------
-- 1. Admin role & audit log tables (no direct client table access)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on table public.admin_users from public, anon, authenticated;

insert into public.admin_users (user_id)
select id from auth.users where lower(email) = 'zia@gmail.com'
on conflict (user_id) do nothing;

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_at_idx
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Role verification & audit helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users as au
    where au.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

create or replace function public.assert_current_user_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from public.admin_users as au where au.user_id = v_uid
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

revoke all on function public.assert_current_user_admin() from public, anon, authenticated;

create or replace function public.log_admin_action(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, details)
  values ((select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

revoke all on function public.log_admin_action(text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Overview RPC
-- ---------------------------------------------------------------------------
create or replace function public.admin_get_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_current_user_admin();
  return jsonb_build_object(
    'totalUsers', (select count(*) from auth.users),
    'totalReports', (select count(*) from public.reports),
    'totalReactions', (select count(*) from public.report_reactions),
    'totalAdmins', (select count(*) from public.admin_users),
    'severityBreakdown', jsonb_build_object(
      'LOW', (select count(*) from public.reports where severity = 'LOW'),
      'MEDIUM', (select count(*) from public.reports where severity = 'MEDIUM'),
      'HIGH', (select count(*) from public.reports where severity = 'HIGH'),
      'CRITICAL', (select count(*) from public.reports where severity = 'CRITICAL')
    ),
    'recentAudits', coalesce((
      select jsonb_agg(item)
      from (
        select
          l.id,
          l.actor_id as "actorId",
          actor.email as "actorEmail",
          l.action,
          l.target_type as "targetType",
          l.target_id as "targetId",
          l.details,
          l.created_at as "createdAt"
        from public.admin_audit_logs as l
        left join auth.users as actor on actor.id = l.actor_id
        order by l.created_at desc
        limit 8
      ) as item
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_get_overview() from public;
grant execute on function public.admin_get_overview() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reports CRUD RPCs (exposes real author even for anonymous reports)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_reports(
  p_search text default '',
  p_severity text default 'ALL'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
  v_severity text := upper(btrim(coalesce(p_severity, 'ALL')));
begin
  perform public.assert_current_user_admin();
  return coalesce((
    select jsonb_agg(item)
    from (
      select
        r.id,
        r.title,
        r.category,
        r.severity,
        r.latitude,
        r.longitude,
        r.reported_at as "reportedAt",
        r.is_anonymous as "isAnonymous",
        r.reporter_label as "reporterLabel",
        r.photo_url as "photoUrl",
        r.user_id as "userId",
        u.email as "authorEmail",
        u.raw_user_meta_data ->> 'display_name' as "authorName",
        u.raw_user_meta_data ->> 'phone_number' as "authorPhone",
        (select count(*) from public.report_reactions rr where rr.report_id = r.id and rr.reaction = 'like') as likes,
        (select count(*) from public.report_reactions rr where rr.report_id = r.id and rr.reaction = 'dislike') as dislikes
      from public.reports as r
      left join auth.users as u on u.id = r.user_id
      where (v_severity = 'ALL' or r.severity = v_severity)
        and (
          v_search = ''
          or lower(r.title) like '%' || v_search || '%'
          or lower(r.category) like '%' || v_search || '%'
          or lower(coalesce(u.email, '')) like '%' || v_search || '%'
          or lower(coalesce(r.reporter_label, '')) like '%' || v_search || '%'
        )
      order by r.reported_at desc
      limit 300
    ) as item
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_reports(text, text) from public;
grant execute on function public.admin_list_reports(text, text) to authenticated;

create or replace function public.admin_upsert_report(
  p_id text,
  p_title text,
  p_category text,
  p_severity text,
  p_latitude double precision,
  p_longitude double precision,
  p_is_anonymous boolean,
  p_reporter_label text,
  p_photo_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := public.assert_current_user_admin();
  v_id text := coalesce(nullif(btrim(p_id), ''), 'rpt-' || (extract(epoch from now()) * 1000)::bigint::text);
  v_existed boolean;
  v_row public.reports%rowtype;
begin
  select exists(select 1 from public.reports where id = v_id) into v_existed;

  insert into public.reports (
    id, title, category, severity, latitude, longitude,
    reported_at, captured_at, is_anonymous, reporter_label, photo_url, user_id, watermark_metadata
  )
  values (
    v_id,
    btrim(p_title),
    btrim(p_category),
    upper(btrim(p_severity)),
    p_latitude,
    p_longitude,
    now(),
    now(),
    coalesce(p_is_anonymous, false),
    case when coalesce(p_is_anonymous, false) then 'Anonim' else nullif(btrim(p_reporter_label), '') end,
    nullif(btrim(p_photo_url), ''),
    v_admin_id,
    jsonb_build_object('capturedAt', now(), 'coordinates', jsonb_build_object('latitude', p_latitude, 'longitude', p_longitude))
  )
  on conflict (id) do update
  set
    title = excluded.title,
    category = excluded.category,
    severity = excluded.severity,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    is_anonymous = excluded.is_anonymous,
    reporter_label = excluded.reporter_label,
    photo_url = excluded.photo_url
  returning * into v_row;

  perform public.log_admin_action(
    case when v_existed then 'UPDATE_REPORT' else 'CREATE_REPORT' end,
    'report',
    v_row.id,
    jsonb_build_object('title', v_row.title, 'severity', v_row.severity)
  );

  return jsonb_build_object(
    'id', v_row.id,
    'title', v_row.title,
    'category', v_row.category,
    'severity', v_row.severity,
    'latitude', v_row.latitude,
    'longitude', v_row.longitude,
    'reportedAt', v_row.reported_at,
    'isAnonymous', v_row.is_anonymous,
    'reporterLabel', v_row.reporter_label,
    'photoUrl', v_row.photo_url,
    'userId', v_row.user_id
  );
end;
$$;

revoke all on function public.admin_upsert_report(text, text, text, text, double precision, double precision, boolean, text, text) from public;
grant execute on function public.admin_upsert_report(text, text, text, text, double precision, double precision, boolean, text, text) to authenticated;

create or replace function public.admin_delete_report(p_report_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  perform public.assert_current_user_admin();
  select title into v_title from public.reports where id = p_report_id;
  delete from public.reports where id = p_report_id;
  if not found then
    return false;
  end if;
  perform public.log_admin_action(
    'DELETE_REPORT',
    'report',
    p_report_id,
    jsonb_build_object('title', coalesce(v_title, ''))
  );
  return true;
end;
$$;

revoke all on function public.admin_delete_report(text) from public;
grant execute on function public.admin_delete_report(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Users list, detail/history, edit, role, ban & delete RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_users(p_search text default '')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.assert_current_user_admin();
  return coalesce((
    select jsonb_agg(item)
    from (
      select
        u.id,
        u.email,
        u.raw_user_meta_data ->> 'display_name' as "displayName",
        u.raw_user_meta_data ->> 'phone_number' as "phoneNumber",
        u.created_at as "createdAt",
        u.last_sign_in_at as "lastSignInAt",
        u.banned_until as "bannedUntil",
        exists(select 1 from public.admin_users au where au.user_id = u.id) as "isAdmin",
        (select count(*) from public.reports r where r.user_id = u.id) as "reportsCount",
        (
          select count(*)
          from public.report_reactions rr
          join public.reports r on r.id = rr.report_id
          where r.user_id = u.id and rr.reaction = 'like'
        ) as "likesReceived",
        (select count(*) from public.report_reactions rr where rr.user_id = u.id) as "reactionsGiven"
      from auth.users as u
      where v_search = ''
        or lower(coalesce(u.email, '')) like '%' || v_search || '%'
        or lower(coalesce(u.raw_user_meta_data ->> 'display_name', '')) like '%' || v_search || '%'
        or lower(coalesce(u.raw_user_meta_data ->> 'phone_number', '')) like '%' || v_search || '%'
      order by u.created_at desc
      limit 300
    ) as item
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_users(text) from public;
grant execute on function public.admin_list_users(text) to authenticated;

create or replace function public.admin_get_user_detail(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user jsonb;
begin
  perform public.assert_current_user_admin();
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', u.raw_user_meta_data ->> 'display_name',
    'phoneNumber', u.raw_user_meta_data ->> 'phone_number',
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'bannedUntil', u.banned_until,
    'isAdmin', exists(select 1 from public.admin_users au where au.user_id = u.id),
    'reportsCount', (select count(*) from public.reports r where r.user_id = u.id),
    'likesReceived', (
      select count(*)
      from public.report_reactions rr
      join public.reports r on r.id = rr.report_id
      where r.user_id = u.id and rr.reaction = 'like'
    ),
    'reactionsGiven', (select count(*) from public.report_reactions rr where rr.user_id = u.id)
  )
  into v_user
  from auth.users as u
  where u.id = p_user_id;

  if v_user is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'user', v_user,
    'reports', coalesce((
      select jsonb_agg(item)
      from (
        select
          r.id,
          r.title,
          r.category,
          r.severity,
          r.reported_at as "reportedAt",
          r.is_anonymous as "isAnonymous",
          r.photo_url as "photoUrl"
        from public.reports as r
        where r.user_id = p_user_id
        order by r.reported_at desc
        limit 100
      ) as item
    ), '[]'::jsonb),
    'reactions', coalesce((
      select jsonb_agg(item)
      from (
        select
          rr.report_id as "reportId",
          r.title as "reportTitle",
          rr.reaction,
          rr.created_at as "createdAt"
        from public.report_reactions as rr
        left join public.reports as r on r.id = rr.report_id
        where rr.user_id = p_user_id
        order by rr.created_at desc
        limit 100
      ) as item
    ), '[]'::jsonb),
    'auditLogs', coalesce((
      select jsonb_agg(item)
      from (
        select
          l.id,
          l.actor_id as "actorId",
          actor.email as "actorEmail",
          l.action,
          l.target_type as "targetType",
          l.target_id as "targetId",
          l.details,
          l.created_at as "createdAt"
        from public.admin_audit_logs as l
        left join auth.users as actor on actor.id = l.actor_id
        where l.actor_id = p_user_id
          or (l.target_type = 'user' and l.target_id = p_user_id::text)
        order by l.created_at desc
        limit 50
      ) as item
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_get_user_detail(uuid) from public;
grant execute on function public.admin_get_user_detail(uuid) to authenticated;

create or replace function public.admin_update_user_profile(
  p_user_id uuid,
  p_display_name text,
  p_phone_number text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_display_name, ''));
  v_phone text := btrim(coalesce(p_phone_number, ''));
begin
  perform public.assert_current_user_admin();
  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
    || jsonb_build_object('display_name', v_name, 'phone_number', v_phone)
  where id = p_user_id;

  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  perform public.log_admin_action(
    'UPDATE_USER',
    'user',
    p_user_id::text,
    jsonb_build_object('displayName', v_name, 'phoneNumber', v_phone)
  );

  return jsonb_build_object('id', p_user_id, 'displayName', v_name, 'phoneNumber', v_phone);
end;
$$;

revoke all on function public.admin_update_user_profile(uuid, text, text) from public;
grant execute on function public.admin_update_user_profile(uuid, text, text) to authenticated;

create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_is_admin boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := public.assert_current_user_admin();
begin
  if p_user_id = v_admin_id and not p_is_admin then
    raise exception 'Cannot revoke your own admin role';
  end if;

  if p_is_admin then
    insert into public.admin_users (user_id, granted_by)
    values (p_user_id, v_admin_id)
    on conflict (user_id) do nothing;
  else
    delete from public.admin_users where user_id = p_user_id;
  end if;

  perform public.log_admin_action(
    case when p_is_admin then 'GRANT_ADMIN' else 'REVOKE_ADMIN' end,
    'user',
    p_user_id::text,
    '{}'::jsonb
  );
  return true;
end;
$$;

revoke all on function public.admin_set_user_role(uuid, boolean) from public;
grant execute on function public.admin_set_user_role(uuid, boolean) to authenticated;

create or replace function public.admin_set_user_ban(
  p_user_id uuid,
  p_banned boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := public.assert_current_user_admin();
begin
  if p_user_id = v_admin_id and p_banned then
    raise exception 'Cannot ban your own account';
  end if;

  update auth.users
  set banned_until = case when p_banned then now() + interval '100 years' else null end
  where id = p_user_id;

  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  perform public.log_admin_action(
    case when p_banned then 'BAN_USER' else 'UNBAN_USER' end,
    'user',
    p_user_id::text,
    '{}'::jsonb
  );
  return true;
end;
$$;

revoke all on function public.admin_set_user_ban(uuid, boolean) from public;
grant execute on function public.admin_set_user_ban(uuid, boolean) to authenticated;

create or replace function public.admin_delete_user(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := public.assert_current_user_admin();
  v_email text;
begin
  if p_user_id = v_admin_id then
    raise exception 'Cannot delete your own account';
  end if;

  select email into v_email from auth.users where id = p_user_id;
  delete from auth.users where id = p_user_id;
  if not found then
    return false;
  end if;

  perform public.log_admin_action(
    'DELETE_USER',
    'user',
    p_user_id::text,
    jsonb_build_object('email', coalesce(v_email, ''))
  );
  return true;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Audit logs list RPC
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_audit_logs(p_limit int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_current_user_admin();
  return coalesce((
    select jsonb_agg(item)
    from (
      select
        l.id,
        l.actor_id as "actorId",
        actor.email as "actorEmail",
        l.action,
        l.target_type as "targetType",
        l.target_id as "targetId",
        l.details,
        l.created_at as "createdAt"
      from public.admin_audit_logs as l
      left join auth.users as actor on actor.id = l.actor_id
      order by l.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) as item
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_audit_logs(int) from public;
grant execute on function public.admin_list_audit_logs(int) to authenticated;
