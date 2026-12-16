create table if not exists public.stock_list_inventory (
  id integer primary key check (id = 1),
  revision uuid not null default gen_random_uuid(),
  vehicles jsonb not null check (jsonb_typeof(vehicles) = 'array' and jsonb_array_length(vehicles) between 1 and 2000),
  uploaded_at timestamptz not null default now()
);

create table if not exists public.stock_list_insights (
  inventory_revision uuid not null,
  report_date date not null,
  generated_at timestamptz not null default now(),
  cards jsonb not null check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) <= 5),
  coverage jsonb not null check (jsonb_typeof(coverage) = 'array'),
  primary key (inventory_revision, report_date)
);

alter table public.stock_list_inventory enable row level security;
alter table public.stock_list_insights enable row level security;

revoke all on public.stock_list_inventory, public.stock_list_insights from public, anon, authenticated;
grant select on public.stock_list_inventory, public.stock_list_insights to authenticated;
grant select, insert, update, delete on public.stock_list_inventory, public.stock_list_insights to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'stock_list_inventory' and policyname = 'Copilot staff can read stock'
  ) then
    create policy "Copilot staff can read stock"
      on public.stock_list_inventory for select to authenticated using (true);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'stock_list_insights' and policyname = 'Copilot staff can read stock insights'
  ) then
    create policy "Copilot staff can read stock insights"
      on public.stock_list_insights for select to authenticated using (true);
  end if;
end
$$;
