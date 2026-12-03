import { analyticsSource } from "@/lib/analytics/source";
import { filterMetaMetricsForAdAccount, type MetaMetric } from "@/lib/meta/analytics";
import { parseGa4GeographicSnapshot, parseGa4Snapshot, type Ga4Snapshot } from "@/lib/ga4/dashboard";
import { getGa4Connection, getGa4LinkedGoogleAdsCampaigns, getSavedGoogleAdsReport, type Ga4Connection } from "@/lib/integrations/google-analytics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AnalyticsHub } from "./analytics-hub";
import { Ga4AnalyticsDashboard } from "./ga4-analytics-dashboard";
import { GoogleAdsAnalyticsDashboard } from "./google-ads-analytics-dashboard";
import { MetaAnalyticsDashboard } from "./meta-analytics-dashboard";
import { SocialMediaAnalyticsDashboard } from "./social-media-analytics-dashboard";
import { classifySocialBrand, type SocialPlatform, type SocialPost, type SocialProfileSnapshot } from "@/lib/social/analytics";

type MetricRow = { id: string; ad_account_id: string | null; external_campaign_id: string; metric_date: string; impressions: number; reach: number; clicks: number; spend: number; link_clicks: number; ctr: number; cpc: number; cpm: number; updated_at: string | null; campaigns: { name: string; status: string; meta_effective_status: string | null } | { name: string; status: string; meta_effective_status: string | null }[] | null };
type SocialConnectionRow = { id: string; platform: SocialPlatform; status: string };
type SocialSnapshotRow = { id: string; connection_id: string; snapshot_date: string; followers: number | null; new_followers: number | null; unfollows: number | null; profile_visits: number | null; reach: number | null; impressions: number | null; engagements: number | null; video_views: number | null; social_connections: { platform: SocialPlatform } | { platform: SocialPlatform }[] | null };
type SocialPostRow = { id: string; connection_id: string; platform: SocialPlatform; external_post_id: string; permalink: string | null; media_type: string | null; thumbnail_url: string | null; caption: string | null; published_at: string | null; assigned_brand: "Skoda" | "Volvo" | "Peugeot" | "Mazda" | null; reach: number | null; impressions: number | null; engagements: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; video_views: number | null; metric_date: string };
const numeric = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const campaign = (value: MetricRow["campaigns"]) => Array.isArray(value) ? value[0] ?? null : value;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const params = await searchParams; const supabase = await createClient(); const { data: { user } } = await supabase.auth.getUser();
  const metaConnectionResult = user
    ? await supabase.from("meta_connections").select("connection_status,ad_account_id,ad_account_name,last_sync_at,last_sync_status,last_refresh_error").eq("user_id", user.id).maybeSingle()
    : { data: null, error: null };
  let ga4Connection: Ga4Connection | null = null;
  let ga4ConnectionError: string | null = null;
  if (user) {
    try {
      // Match the established Integrations lookup. This server-side helper is
      // the source of truth for the encrypted GA4 connection record.
      ga4Connection = await getGa4Connection(user.id);
    } catch (error) {
      ga4ConnectionError = error instanceof Error ? error.message : "Google Analytics connection status could not be read.";
    }
  }
  const source = analyticsSource(params.source);
  const googleAds = (async () => {
    if (!user || source !== "google-ads") return { campaigns: null, status: "Setup required" };
    const { data: setting, error } = await supabase.from("integration_settings")
      .select("account_identifier")
      .eq("user_id", user.id)
      .eq("provider", "google-ads")
      .maybeSingle();
    if (error) return { campaigns: null, status: "Report unavailable", message: "The saved Google Ads account could not be loaded." };
    if (!setting?.account_identifier) {
      return { campaigns: null, status: "Setup required", message: "Save the linked Google Ads customer ID in Integrations." };
    }
    if (!ga4Connection || ga4Connection.needs_reauth) {
      return { campaigns: null, status: "Google Analytics connection required", message: "Connect Google Analytics to the linked Carlow property." };
    }
    try {
      const saved = await getSavedGoogleAdsReport(ga4Connection, setting.account_identifier).catch(() => null);
      if (saved) {
        const refreshed = new Intl.DateTimeFormat("en-IE", {
          dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin"
        }).format(new Date(saved.refreshed_at));
        return { campaigns: saved.campaigns, status: "Last daily refresh " + refreshed };
      }
      return { campaigns: await getGa4LinkedGoogleAdsCampaigns(ga4Connection, setting.account_identifier), status: "Linked via Google Analytics" };
    } catch {
      return { campaigns: null, status: "Report unavailable", message: "Google Analytics could not return campaign reporting for the saved advertiser account." };
    }
  })();
  const connection = metaConnectionResult.data;
  const metricsResult = connection?.ad_account_id ? await supabase.from("meta_ads_metrics").select("id,ad_account_id,external_campaign_id,metric_date,impressions,reach,clicks,spend,link_clicks,ctr,cpc,cpm,updated_at,campaigns!inner(name,status,meta_effective_status)").eq("ad_account_id", connection.ad_account_id).eq("campaigns.meta_effective_status", "ACTIVE").order("metric_date", { ascending: true }).limit(10_000) : { data: [], error: null };
  const accountTaggedRows = ((metricsResult.data ?? []) as MetricRow[]).map((row) => ({ ...row, adAccountId: row.ad_account_id }));
  const scopedRows = connection?.ad_account_id ? filterMetaMetricsForAdAccount(accountTaggedRows, connection.ad_account_id) : [];
  const metrics = scopedRows.map((row) => { const campaignData = campaign(row.campaigns); return { id: row.id, externalCampaignId: row.external_campaign_id, campaignName: campaignData?.name ?? row.external_campaign_id, campaignStatus: campaignData?.meta_effective_status ?? null, metricDate: row.metric_date, impressions: numeric(row.impressions), reach: numeric(row.reach), clicks: numeric(row.clicks), spend: numeric(row.spend), linkClicks: numeric(row.link_clicks), ctr: numeric(row.ctr), cpc: numeric(row.cpc), cpm: numeric(row.cpm), updatedAt: row.updated_at } satisfies MetaMetric; });
  const ga4SnapshotResult = user && ga4Connection?.property_id
    ? await createAdminClient().from("ga4_snapshots").select("generated_at,property_id,payload").eq("user_id", user.id).eq("property_id", ga4Connection.property_id).order("generated_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null, error: null };
  const ga4Snapshot = ga4SnapshotResult.data as Ga4Snapshot | null; const ga4Data = parseGa4Snapshot(ga4Snapshot); const ga4Geography = parseGa4GeographicSnapshot(ga4Snapshot);
  const socialConnectionResult = user ? await supabase.from("social_connections").select("id,platform,status").eq("user_id", user.id).eq("status", "connected") : { data: [], error: null };
  const socialConnections = (socialConnectionResult.data ?? []) as SocialConnectionRow[];
  const socialConnectionIds = socialConnections.map((item) => item.id);
  const [socialSnapshotsResult, socialPostsResult] = socialConnectionIds.length ? await Promise.all([
    supabase.from("social_profile_snapshots").select("id,connection_id,snapshot_date,followers,new_followers,unfollows,profile_visits,reach,impressions,engagements,video_views,social_connections!inner(platform)").in("connection_id", socialConnectionIds).order("snapshot_date", { ascending: true }).limit(10_000),
    supabase.from("social_post_metrics").select("id,connection_id,platform,external_post_id,permalink,media_type,thumbnail_url,caption,published_at,assigned_brand,reach,impressions,engagements,likes,comments,shares,saves,video_views,metric_date").in("connection_id", socialConnectionIds).order("metric_date", { ascending: true }).limit(10_000)
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const socialSnapshots = ((socialSnapshotsResult.data ?? []) as SocialSnapshotRow[]).map((row) => ({ id: row.id, connectionId: row.connection_id, platform: (Array.isArray(row.social_connections) ? row.social_connections[0] : row.social_connections)?.platform ?? "facebook", snapshotDate: row.snapshot_date, followers: row.followers, newFollowers: row.new_followers, unfollows: row.unfollows, profileVisits: row.profile_visits, reach: row.reach, impressions: row.impressions, engagements: row.engagements, videoViews: row.video_views } satisfies SocialProfileSnapshot));
  const socialPosts = ((socialPostsResult.data ?? []) as SocialPostRow[]).map((row) => ({ id: row.id, connectionId: row.connection_id, platform: row.platform, externalPostId: row.external_post_id, permalink: row.permalink, mediaType: row.media_type, thumbnailUrl: row.thumbnail_url, caption: row.caption, publishedAt: row.published_at, assignedBrand: classifySocialBrand({ caption: row.caption, assignedBrand: row.assigned_brand }), reach: row.reach, impressions: row.impressions, engagements: row.engagements, likes: row.likes, comments: row.comments, shares: row.shares, saves: row.saves, videoViews: row.video_views, metricDate: row.metric_date } satisfies SocialPost));
  const googleAdsReport = await googleAds;
  return <AnalyticsHub initialSource={source} meta={<MetaAnalyticsDashboard connection={connection ? { status: connection.connection_status, adAccountId: connection.ad_account_id, adAccountName: connection.ad_account_name, lastSyncStatus: connection.last_sync_status, lastError: connection.last_refresh_error } : null} metrics={metrics} today={new Date().toISOString().slice(0, 10)} dataError={metaConnectionResult.error?.message ?? metricsResult.error?.message ?? null}/>} googleAds={<GoogleAdsAnalyticsDashboard {...googleAdsReport}/>} ga4={<Ga4AnalyticsDashboard connection={{ connected: Boolean(ga4Connection && !ga4Connection.needs_reauth), propertyId: ga4Connection?.property_id ?? null, lastError: ga4Connection?.last_error ?? null }} data={ga4Data} geography={ga4Geography} dataError={ga4ConnectionError ?? ga4SnapshotResult.error?.message ?? null}/>} social={<SocialMediaAnalyticsDashboard connected={socialConnections.length > 0} snapshots={socialSnapshots} posts={socialPosts} dataError={socialConnectionResult.error?.message ?? socialSnapshotsResult.error?.message ?? socialPostsResult.error?.message ?? null} today={new Date().toISOString().slice(0, 10)}/>}/>;
}
