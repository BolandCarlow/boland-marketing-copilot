-- Meta campaign delivery status is synced from the Campaign object rather than inferred from its name.
alter table public.campaigns
  add column if not exists meta_effective_status text;

alter table public.campaigns
  drop constraint if exists campaigns_status_check;

alter table public.campaigns
  add constraint campaigns_status_check
  check (status in ('draft', 'active', 'paused', 'archived', 'deleted', 'completed', 'unknown'));

create index if not exists campaigns_meta_effective_status_idx
  on public.campaigns (source_id, meta_effective_status)
  where meta_effective_status is not null;

-- Preserve historic metric rows. Where an older payload already includes a Meta
-- status, seed it so the Active-only query can use it immediately. All other
-- campaigns are updated from Meta on the next sync and remain excluded until then.
update public.campaigns campaigns
set meta_effective_status = upper(coalesce(
  metrics.raw_payload ->> 'effective_status',
  metrics.raw_payload ->> 'campaign_effective_status',
  metrics.raw_payload ->> 'status'
))
from public.meta_ads_metrics metrics
join public.marketing_sources sources on sources.id = metrics.source_id
where campaigns.id = metrics.campaign_id
  and sources.provider = 'meta-ads'
  and campaigns.meta_effective_status is null
  and coalesce(
    metrics.raw_payload ->> 'effective_status',
    metrics.raw_payload ->> 'campaign_effective_status',
    metrics.raw_payload ->> 'status'
  ) is not null;

comment on column public.campaigns.meta_effective_status is
  'Latest Meta Campaign effective_status/status from Graph API. Analytics includes only ACTIVE campaigns.';
