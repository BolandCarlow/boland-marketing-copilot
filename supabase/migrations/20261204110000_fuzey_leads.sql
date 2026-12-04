create table if not exists public.fuzey_lead_snapshots (
  period_end date primary key,
  period_start date not null,
  source_counts jsonb not null check (jsonb_typeof(source_counts) = 'array'),
  captured_at timestamptz not null default now(),
  captured_by uuid not null default auth.uid() references auth.users(id),
  check (period_end - period_start = 29)
);

alter table public.fuzey_lead_snapshots enable row level security;
drop policy if exists "Staff can read Fuzey snapshots" on public.fuzey_lead_snapshots;
create policy "Staff can read Fuzey snapshots" on public.fuzey_lead_snapshots
  for select to authenticated using (true);
drop policy if exists "Staff can add Fuzey snapshots" on public.fuzey_lead_snapshots;
create policy "Staff can add Fuzey snapshots" on public.fuzey_lead_snapshots
  for insert to authenticated with check (captured_by = auth.uid());
drop policy if exists "Staff can refresh Fuzey snapshots" on public.fuzey_lead_snapshots;
create policy "Staff can refresh Fuzey snapshots" on public.fuzey_lead_snapshots
  for update to authenticated using (true) with check (captured_by = auth.uid());
revoke all on public.fuzey_lead_snapshots from anon;
grant select, insert, update on public.fuzey_lead_snapshots to authenticated;

alter table public.leads
  add column if not exists fuzey_contact_url text,
  add column if not exists fuzey_vehicle_enquiry text;

create or replace function public.ingest_fuzey_leads(enquiries jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with imported as (
    insert into public.leads as existing (
      import_provider, import_external_id, customer_name, lead_source_id, occurred_at,
      status, fuzey_contact_url, fuzey_vehicle_enquiry, registration_or_stock_number
    )
    select 'fuzey', incoming.external_id, incoming.customer_name,
      (select id from public.lead_sources where name = incoming.source), incoming.occurred_at,
      'New', incoming.contact_url, incoming.vehicle_enquiry, incoming.registration_or_stock_number
    from jsonb_to_recordset(enquiries) as incoming(
      external_id text, customer_name text, source text, occurred_at timestamptz,
      contact_url text, vehicle_enquiry text, registration_or_stock_number text
    )
    order by incoming.external_id
    on conflict (import_provider, import_external_id)
      where import_provider is not null and import_external_id is not null
    do update set
      fuzey_vehicle_enquiry = coalesce(existing.fuzey_vehicle_enquiry, excluded.fuzey_vehicle_enquiry),
      registration_or_stock_number = coalesce(existing.registration_or_stock_number, excluded.registration_or_stock_number),
      updated_at = now()
    where (existing.fuzey_vehicle_enquiry is null and excluded.fuzey_vehicle_enquiry is not null)
       or (existing.registration_or_stock_number is null and excluded.registration_or_stock_number is not null)
    returning 1
  )
  select count(*)::integer from imported;
$$;

revoke all on function public.ingest_fuzey_leads(jsonb) from public, anon;
grant execute on function public.ingest_fuzey_leads(jsonb) to authenticated;
