create table if not exists public.marketing_brand_budgets (
  budget_year integer not null check (budget_year between 2000 and 2100),
  brand text not null check (brand in ('skoda', 'volvo', 'peugeot', 'mazda')),
  amount numeric(12,2) not null check (amount > 0),
  updated_at timestamptz not null default now(),
  primary key (budget_year, brand)
);

alter table public.marketing_brand_budgets enable row level security;
revoke all on public.marketing_brand_budgets from public, anon, authenticated;
grant select, insert, update on public.marketing_brand_budgets to authenticated;

create policy "Copilot staff can read brand budgets"
  on public.marketing_brand_budgets for select to authenticated using (true);
create policy "Copilot staff can set brand budgets"
  on public.marketing_brand_budgets for insert to authenticated with check (true);
create policy "Copilot staff can edit brand budgets"
  on public.marketing_brand_budgets for update to authenticated using (true) with check (true);
