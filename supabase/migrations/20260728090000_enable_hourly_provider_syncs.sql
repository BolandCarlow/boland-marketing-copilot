-- Hourly scheduler safeguards for the live GA4 and Meta Ads Edge Functions.
-- A lock key is stored on the existing job record rather than adding a second
-- scheduler/lock table. The partial unique index permits completed history but
-- prevents a connection from having more than one pending or processing run.
alter table public.marketing_sync_jobs
  add column if not exists connection_lock_key text;

create unique index if not exists marketing_sync_jobs_active_connection_lock_idx
  on public.marketing_sync_jobs (connection_lock_key)
  where connection_lock_key is not null
    and status in ('pending', 'processing');

create index if not exists marketing_sync_jobs_connection_lock_idx
  on public.marketing_sync_jobs (connection_lock_key, queued_at desc)
  where connection_lock_key is not null;

-- Meta's scheduler is globally hourly. Preserve opt-out choices, while moving
-- existing enabled connections away from obsolete per-connection cadences.
update public.meta_connections
set sync_frequency = 'hourly'
where scheduled_sync_enabled
  and sync_frequency is distinct from 'hourly';

comment on column public.marketing_sync_jobs.connection_lock_key is
  'Provider and connection scoped lock for active scheduled/manual sync jobs.';
