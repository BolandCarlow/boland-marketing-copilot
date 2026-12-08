create index if not exists leads_fuzey_contact_time_idx
  on public.leads (fuzey_contact_url, occurred_at) where import_provider = 'fuzey';

insert into public.lead_sources (name, slug, channel, tracks_marketing_spend)
values ('SMS', 'sms', 'messaging', false)
on conflict (slug) do nothing;

create or replace function public.record_fuzey_vehicle_enquiries(enquiries jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  entry record;
  source_id uuid;
  matched public.leads%rowtype;
  added integer := 0;
  classified integer := 0;
  unchanged integer := 0;
  service integer := 0;
begin
  if jsonb_typeof(enquiries) is distinct from 'array' or jsonb_array_length(enquiries) not between 1 and 500 then
    raise exception 'Choose between 1 and 500 Open inbox enquiries';
  end if;

  -- Match the source and displayed minute even when an older CSV included seconds.
  for entry in select * from jsonb_to_recordset(enquiries) as incoming(
    external_id text, source text, occurred_at timestamptz, contact_url text, vehicle_enquiry text
  ) order by external_id loop
    if entry.external_id is null or char_length(entry.external_id) > 160
      or entry.contact_url is null or entry.contact_url !~ '^https://app\.fuzey\.io/438/(contacts|inbox)/[0-9]{1,24}$'
      or entry.occurred_at is null or entry.occurred_at > now() + interval '5 minutes'
      or coalesce(char_length(entry.vehicle_enquiry), 0) > 200 then
      raise exception 'Invalid Open inbox enquiry';
    end if;
    select id into source_id from public.lead_sources where name = entry.source and is_active limit 1;
    if source_id is null then raise exception 'Unknown Fuzey enquiry source'; end if;

    perform pg_advisory_xact_lock(hashtextextended(entry.external_id, 0));
    select l.* into matched from public.leads l
    where l.import_provider = 'fuzey' and l.fuzey_contact_url = entry.contact_url
      and l.lead_source_id = source_id
      and l.occurred_at >= date_trunc('minute', entry.occurred_at)
      and l.occurred_at < date_trunc('minute', entry.occurred_at) + interval '1 minute'
    order by case l.fuzey_enquiry_kind when 'service' then 0 when 'sales' then 1 else 2 end,
      abs(extract(epoch from (l.occurred_at - entry.occurred_at))), l.id
    limit 1 for update;

    if not found then
      insert into public.leads (
        import_provider, import_external_id, customer_name, lead_source_id, occurred_at,
        status, fuzey_contact_url, fuzey_vehicle_enquiry, fuzey_enquiry_kind
      ) values (
        'fuzey', entry.external_id, 'Fuzey vehicle enquiry', source_id, entry.occurred_at,
        'New', entry.contact_url, entry.vehicle_enquiry, 'sales'
      );
      added := added + 1;
    elsif matched.fuzey_enquiry_kind = 'service' then
      service := service + 1;
    else
      update public.leads set fuzey_enquiry_kind = 'sales',
        fuzey_vehicle_enquiry = coalesce(matched.fuzey_vehicle_enquiry, entry.vehicle_enquiry),
        updated_at = now()
      where id = matched.id and (matched.fuzey_enquiry_kind <> 'sales'
        or (matched.fuzey_vehicle_enquiry is null and entry.vehicle_enquiry is not null));
      if matched.fuzey_enquiry_kind = 'sales' then unchanged := unchanged + 1;
      else classified := classified + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('added', added, 'classified', classified, 'unchanged', unchanged, 'service', service);
end;
$$;

revoke all on function public.record_fuzey_vehicle_enquiries(jsonb) from public, anon;
grant execute on function public.record_fuzey_vehicle_enquiries(jsonb) to authenticated;
