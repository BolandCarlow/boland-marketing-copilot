create table if not exists public.google_ads_daily_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  property_id text not null,
  customer_id text not null check (customer_id ~ '^[0-9]{10}$'),
  refreshed_at timestamptz not null,
  campaigns jsonb not null check (jsonb_typeof(campaigns) = 'array'),
  primary key (user_id, property_id, customer_id)
);

alter table public.google_ads_daily_reports enable row level security;
revoke all on public.google_ads_daily_reports from public, anon, authenticated;
grant select, insert, update on public.google_ads_daily_reports to service_role;

create or replace function public.save_google_ads_daily_report(
  report_user uuid, property text, customer text, report_time timestamptz, report_campaigns jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.google_ads_daily_reports as saved (user_id, property_id, customer_id, refreshed_at, campaigns)
  values ($1, $2, $3, $4, $5)
  on conflict (user_id, property_id, customer_id) do update
  set refreshed_at = excluded.refreshed_at, campaigns = excluded.campaigns
  where saved.refreshed_at < excluded.refreshed_at;
$$;

revoke execute on function public.save_google_ads_daily_report(uuid, text, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.save_google_ads_daily_report(uuid, text, text, timestamptz, jsonb) to service_role;
