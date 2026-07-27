import { analyticsSource } from "@/lib/analytics/source";
import { filterMetaMetricsForAdAccount, type MetaMetric } from "@/lib/meta/analytics";
import { parseGa4GeographicSnapshot, parseGa4Snapshot, type Ga4Snapshot } from "@/lib/ga4/dashboard";
import { createClient } from "@/lib/supabase/server";
import { AnalyticsHub } from "./analytics-hub";
import { Ga4AnalyticsDashboard } from "./ga4-analytics-dashboard";
import { MetaAnalyticsDashboard } from "./meta-analytics-dashboard";

type MetricRow = { id: string; ad_account_id: string | null; external_campaign_id: string; metric_date: string; impressions: number; reach: number; clicks: number; spend: number; link_clicks: number; ctr: number; cpc: number; cpm: number; updated_at: string | null; campaigns: { name: string; status: string; meta_effective_status: string | null } | { name: string; status: string; meta_effective_status: string | null }[] | null };
type Ga4ConnectionRow = { property_id: string; needs_reauth: boolean; last_error: string | null };
const numeric = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const campaign = (value: MetricRow["campaigns"]) => Array.isArray(value) ? value[0] ?? null : value;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const params = await searchParams; const supabase = await createClient(); const { data: { user } } = await supabase.auth.getUser();
  const [metaConnectionResult, ga4ConnectionResult] = user ? await Promise.all([
    supabase.from("meta_connections").select("connection_status,ad_account_id,ad_account_name,last_sync_at,last_sync_status,last_refresh_error").eq("user_id", user.id).maybeSingle(),
    supabase.from("ga4_connections").select("property_id,needs_reauth,last_error").eq("user_id", user.id).maybeSingle()
  ]) : [{ data: null, error: null }, { data: null, error: null }];
  const connection = metaConnectionResult.data;
  const metricsResult = connection?.ad_account_id ? await supabase.from("meta_ads_metrics").select("id,ad_account_id,external_campaign_id,metric_date,impressions,reach,clicks,spend,link_clicks,ctr,cpc,cpm,updated_at,campaigns!inner(name,status,meta_effective_status)").eq("ad_account_id", connection.ad_account_id).eq("campaigns.meta_effective_status", "ACTIVE").order("metric_date", { ascending: true }).limit(10_000) : { data: [], error: null };
  const accountTaggedRows = ((metricsResult.data ?? []) as MetricRow[]).map((row) => ({ ...row, adAccountId: row.ad_account_id }));
  const scopedRows = connection?.ad_account_id ? filterMetaMetricsForAdAccount(accountTaggedRows, connection.ad_account_id) : [];
  const metrics = scopedRows.map((row) => { const campaignData = campaign(row.campaigns); return { id: row.id, externalCampaignId: row.external_campaign_id, campaignName: campaignData?.name ?? row.external_campaign_id, campaignStatus: campaignData?.meta_effective_status ?? null, metricDate: row.metric_date, impressions: numeric(row.impressions), reach: numeric(row.reach), clicks: numeric(row.clicks), spend: numeric(row.spend), linkClicks: numeric(row.link_clicks), ctr: numeric(row.ctr), cpc: numeric(row.cpc), cpm: numeric(row.cpm), updatedAt: row.updated_at } satisfies MetaMetric; });
  const ga4Connection = ga4ConnectionResult.data as Ga4ConnectionRow | null;
  const ga4SnapshotResult = user && ga4Connection?.property_id ? await supabase.from("ga4_snapshots").select("generated_at,property_id,payload").eq("user_id", user.id).eq("property_id", ga4Connection.property_id).order("generated_at", { ascending: false }).limit(1).maybeSingle() : { data: null, error: null };
  const ga4Snapshot = ga4SnapshotResult.data as Ga4Snapshot | null; const ga4Data = parseGa4Snapshot(ga4Snapshot); const ga4Geography = parseGa4GeographicSnapshot(ga4Snapshot);
  return <AnalyticsHub initialSource={analyticsSource(params.source)} meta={<MetaAnalyticsDashboard connection={connection ? { status: connection.connection_status, adAccountId: connection.ad_account_id, adAccountName: connection.ad_account_name, lastSyncStatus: connection.last_sync_status, lastError: connection.last_refresh_error } : null} metrics={metrics} today={new Date().toISOString().slice(0, 10)} dataError={metaConnectionResult.error?.message ?? metricsResult.error?.message ?? null}/>} ga4={<Ga4AnalyticsDashboard connection={{ connected: Boolean(ga4Connection && !ga4Connection.needs_reauth), propertyId: ga4Connection?.property_id ?? null, lastError: ga4Connection?.last_error ?? null }} data={ga4Data} geography={ga4Geography} dataError={ga4ConnectionResult.error?.message ?? ga4SnapshotResult.error?.message ?? null}/>}/>;
}
