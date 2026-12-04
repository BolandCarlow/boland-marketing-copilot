alter table public.leads
  add column if not exists fuzey_enquiry_kind text not null default 'unverified'
    check (fuzey_enquiry_kind in ('unverified', 'sales', 'service'));

-- The original Fuzey backfill populated this field only for manually
-- matched vehicle and trade-in enquiry cards in the Open inbox.
update public.leads set fuzey_enquiry_kind = 'sales'
where import_provider = 'fuzey'
  and fuzey_enquiry_kind = 'unverified'
  and fuzey_vehicle_enquiry is not null;

create or replace function public.fuzey_sales_breakdown(report_start date, report_end date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with enquiries as (
    select l.fuzey_enquiry_kind as kind, coalesce(s.name, 'Unattributed') as source
    from public.leads l
    left join public.lead_sources s on s.id = l.lead_source_id
    where l.import_provider = 'fuzey'
      and l.occurred_at >= (report_start::timestamp at time zone 'Europe/Dublin')
      and l.occurred_at < ((report_end + 1)::timestamp at time zone 'Europe/Dublin')
  ), sales as (
    select source, count(*) as leads from enquiries where kind = 'sales' group by source
  )
  select jsonb_build_object(
    'source_counts', coalesce((select jsonb_agg(to_jsonb(sales) order by leads desc, source) from sales), '[]'::jsonb),
    'unverified', (select count(*) from enquiries where kind = 'unverified'),
    'service', (select count(*) from enquiries where kind = 'service')
  );
$$;

revoke all on function public.fuzey_sales_breakdown(date, date) from public, anon;
grant execute on function public.fuzey_sales_breakdown(date, date) to authenticated;
