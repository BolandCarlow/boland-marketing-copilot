-- Organic social reporting is intentionally separate from paid Meta Ads data.
create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram')),
  page_id text,
  page_name text,
  instagram_business_account_id text,
  encrypted_access_token text,
  token_expires_at timestamptz,
  status text not null default 'not_connected' check (status in ('not_connected', 'authorization_pending', 'connected', 'needs_reauthorization', 'error')),
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform, page_id)
);

create table if not exists public.social_profile_snapshots (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.social_connections(id) on delete cascade,
  snapshot_date date not null,
  followers integer check (followers is null or followers >= 0),
  new_followers integer check (new_followers is null or new_followers >= 0),
  unfollows integer check (unfollows is null or unfollows >= 0),
  profile_visits integer check (profile_visits is null or profile_visits >= 0),
  reach integer check (reach is null or reach >= 0),
  impressions integer check (impressions is null or impressions >= 0),
  engagements integer check (engagements is null or engagements >= 0),
  video_views integer check (video_views is null or video_views >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, snapshot_date)
);

create table if not exists public.social_post_metrics (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.social_connections(id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram')),
  external_post_id text not null,
  permalink text,
  media_type text,
  thumbnail_url text,
  caption text,
  published_at timestamptz,
  assigned_brand text check (assigned_brand is null or assigned_brand in ('Skoda', 'Volvo', 'Peugeot', 'Mazda')),
  reach integer check (reach is null or reach >= 0),
  impressions integer check (impressions is null or impressions >= 0),
  engagements integer check (engagements is null or engagements >= 0),
  likes integer check (likes is null or likes >= 0),
  comments integer check (comments is null or comments >= 0),
  shares integer check (shares is null or shares >= 0),
  saves integer check (saves is null or saves >= 0),
  video_views integer check (video_views is null or video_views >= 0),
  metric_date date not null,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_post_id, metric_date)
);

create index if not exists social_connections_user_status_idx on public.social_connections (user_id, status);
create index if not exists social_profile_snapshots_connection_date_idx on public.social_profile_snapshots (connection_id, snapshot_date desc);
create index if not exists social_post_metrics_connection_date_idx on public.social_post_metrics (connection_id, metric_date desc);
create index if not exists social_post_metrics_brand_date_idx on public.social_post_metrics (assigned_brand, metric_date desc) where assigned_brand is not null;

alter table public.social_connections enable row level security;
alter table public.social_profile_snapshots enable row level security;
alter table public.social_post_metrics enable row level security;

create policy "Users can manage their social connections" on public.social_connections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can read their own social profile snapshots" on public.social_profile_snapshots for select to authenticated
  using (exists (select 1 from public.social_connections c where c.id = connection_id and c.user_id = (select auth.uid())));
create policy "Users can read their own social post metrics" on public.social_post_metrics for select to authenticated
  using (exists (select 1 from public.social_connections c where c.id = connection_id and c.user_id = (select auth.uid())));

comment on table public.social_connections is 'Future read-only Facebook Page and Instagram Business reporting connections; never reuse paid Meta Ads credentials implicitly.';
comment on table public.social_profile_snapshots is 'Daily aggregated organic profile metrics. Follower totals are snapshots; reach and engagements are period metrics.';
comment on table public.social_post_metrics is 'Organic post-level reporting with safe public thumbnails and no private audience data.';
