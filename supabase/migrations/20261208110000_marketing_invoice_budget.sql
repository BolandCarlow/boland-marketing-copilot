create table if not exists public.marketing_annual_budgets (
  budget_year integer primary key check (budget_year between 2000 and 2100),
  amount numeric(12,2) not null check (amount > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_date date not null check (invoice_date >= '2000-01-01' and invoice_date < '2101-01-01'),
  supplier text not null check (char_length(btrim(supplier)) between 1 and 120),
  reference text not null check (char_length(btrim(reference)) between 1 and 80),
  category text not null check (category in (
    'new-skoda', 'used-skoda', 'new-volvo', 'used-volvo', 'new-peugeot',
    'used-peugeot', 'new-mazda', 'used-mazda', 'general'
  )),
  description text check (char_length(description) <= 240),
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists marketing_invoice_allocation_uidx
  on public.marketing_invoices (lower(btrim(supplier)), lower(btrim(reference)), category);
create index if not exists marketing_invoice_date_idx
  on public.marketing_invoices (invoice_date desc, id desc);

alter table public.marketing_annual_budgets enable row level security;
alter table public.marketing_invoices enable row level security;
revoke all on public.marketing_annual_budgets, public.marketing_invoices from public, anon, authenticated;
grant select, insert, update on public.marketing_annual_budgets, public.marketing_invoices to authenticated;

drop policy if exists "Copilot staff can read budgets" on public.marketing_annual_budgets;
create policy "Copilot staff can read budgets" on public.marketing_annual_budgets for select to authenticated using (true);
drop policy if exists "Copilot staff can add budgets" on public.marketing_annual_budgets;
create policy "Copilot staff can add budgets" on public.marketing_annual_budgets for insert to authenticated with check (true);
drop policy if exists "Copilot staff can edit budgets" on public.marketing_annual_budgets;
create policy "Copilot staff can edit budgets" on public.marketing_annual_budgets for update to authenticated using (true) with check (true);

drop policy if exists "Copilot staff can read invoices" on public.marketing_invoices;
create policy "Copilot staff can read invoices" on public.marketing_invoices for select to authenticated using (true);
drop policy if exists "Copilot staff can add invoices" on public.marketing_invoices;
create policy "Copilot staff can add invoices" on public.marketing_invoices for insert to authenticated with check (true);
drop policy if exists "Copilot staff can edit invoices" on public.marketing_invoices;
create policy "Copilot staff can edit invoices" on public.marketing_invoices for update to authenticated using (true) with check (true);

create or replace function public.marketing_invoice_totals(target_year integer)
returns table (category text, spent numeric, invoice_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select i.category, sum(i.amount), count(*)::integer
  from public.marketing_invoices i
  where i.invoice_date >= make_date(target_year, 1, 1)
    and i.invoice_date < make_date(target_year + 1, 1, 1)
  group by i.category;
$$;

revoke all on function public.marketing_invoice_totals(integer) from public, anon;
grant execute on function public.marketing_invoice_totals(integer) to authenticated;
