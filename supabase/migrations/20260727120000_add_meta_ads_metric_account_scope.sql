-- Scope live Meta metrics to the authenticated user's selected ad account.
alter table public.meta_ads_metrics
  add column if not exists ad_account_id text;

-- A legacy installation can be backfilled only when it has exactly one selected Meta ad account.
with single_account as (
  select min(ad_account_id) as ad_account_id
  from public.meta_connections
  where ad_account_id is not null
  having count(distinct ad_account_id) = 1
)
update public.meta_ads_metrics metrics
set ad_account_id = single_account.ad_account_id
from single_account
where metrics.ad_account_id is null;

alter table public.meta_ads_metrics
  drop constraint if exists meta_ads_metrics_source_id_external_campaign_id_metric_date_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.meta_ads_metrics'::regclass
      and conname = 'meta_ads_metrics_source_account_campaign_date_key'
  ) then
    alter table public.meta_ads_metrics
      add constraint meta_ads_metrics_source_account_campaign_date_key
      unique (source_id, ad_account_id, external_campaign_id, metric_date);
  end if;
end;
$$;

create index if not exists meta_ads_metrics_account_date_idx
  on public.meta_ads_metrics (ad_account_id, metric_date desc);

drop policy if exists "Authenticated users can read Meta Ads metrics" on public.meta_ads_metrics;
drop policy if exists "Users can read metrics for their selected Meta ad account" on public.meta_ads_metrics;
create policy "Users can read metrics for their selected Meta ad account"
  on public.meta_ads_metrics for select to authenticated
  using (
    exists (
      select 1
      from public.meta_connections connection
      where connection.user_id = (select auth.uid())
        and connection.ad_account_id = meta_ads_metrics.ad_account_id
    )
  );
