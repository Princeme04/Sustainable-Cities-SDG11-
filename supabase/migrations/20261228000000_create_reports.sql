-- Public civic issue feed. Do not add reporter identity, NIK, or auth tokens here.
create table if not exists public.reports (
  id text primary key,
  title text not null check (char_length(title) between 1 and 200),
  category text not null check (char_length(category) between 1 and 100),
  severity text not null check (severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  reported_at timestamptz not null,
  captured_at timestamptz not null,
  gps_accuracy double precision check (gps_accuracy is null or gps_accuracy >= 0),
  is_anonymous boolean not null default true,
  reporter_label text,
  watermark_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists reports_reported_at_idx on public.reports (reported_at desc);
create index if not exists reports_category_severity_idx on public.reports (category, severity);

alter table public.reports enable row level security;
revoke all on table public.reports from anon, authenticated;
grant select, insert on table public.reports to anon, authenticated;

drop policy if exists "Anyone can read civic reports" on public.reports;
create policy "Anyone can read civic reports"
  on public.reports for select to anon, authenticated using (true);

drop policy if exists "Anyone can submit civic reports" on public.reports;
create policy "Anyone can submit civic reports"
  on public.reports for insert to anon, authenticated with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'reports'
  ) then
    alter publication supabase_realtime add table public.reports;
  end if;
end
$$;
