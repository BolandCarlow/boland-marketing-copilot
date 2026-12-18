create table if not exists public.ireland_keyword_reports (
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  checked_at timestamptz not null default now(),
  keywords jsonb not null check (jsonb_typeof(keywords) = 'array' and jsonb_array_length(keywords) between 1 and 500),
  primary key (period_end, period_start)
);

alter table public.ireland_keyword_reports enable row level security;
revoke all on public.ireland_keyword_reports from public, anon, authenticated;
grant select on public.ireland_keyword_reports to authenticated;
grant select, insert, update on public.ireland_keyword_reports to service_role;

drop policy if exists "Copilot staff can read Irish keyword reports" on public.ireland_keyword_reports;
create policy "Copilot staff can read Irish keyword reports"
  on public.ireland_keyword_reports for select to authenticated using (true);
