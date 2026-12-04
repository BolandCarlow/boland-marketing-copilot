import Link from "next/link";
import { ArrowUpRight, BarChart3, CircleDollarSign, ContactRound, Globe2, Megaphone, PlugZap, Sparkles, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { executiveChange, executiveGa4Period, executiveRate, executiveSummary, currentMonthExecutivePeriod, sumExecutiveValues, topExecutiveLabel } from "@/lib/dashboard/executive-home";
import { parseGa4Snapshot, type Ga4Snapshot } from "@/lib/ga4/dashboard";
import { createClient } from "@/lib/supabase/server";
import { getGa4Connection, getSavedGoogleAdsReport } from "@/lib/integrations/google-analytics";
import styles from "./home.module.css";
import { ChartCard, MetricCard, PageHeader, StatusBadge } from "./dashboard-ui";
import { salesLeadFilter } from "./leads/fuzey-data";

type MetaConnection = { connection_status: string; ad_account_id: string | null; last_sync_at: string | null; last_sync_status: string | null };
type Lead = { source: unknown; brand: unknown };
type MetaMetric = { spend: number | null; impressions: number | null; link_clicks: number | null };
const number = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 }).format(value);
const currency = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${(value * 100).toFixed(1)}%`;
const relationName = (value: unknown) => { const relation = Array.isArray(value) ? value[0] : value; return relation && typeof relation === "object" && "name" in relation && typeof relation.name === "string" ? relation.name : null; };
const monthLabel = (date: Date) => new Intl.DateTimeFormat("en-IE", { month: "long", year: "numeric", timeZone: "Europe/Dublin" }).format(date);
const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin" }).format(new Date(value)) : "Awaiting refresh";
const latest = (...values: Array<string | null | undefined>) => values.filter((value): value is string => Boolean(value)).sort((left, right) => Date.parse(right) - Date.parse(left))[0] ?? null;

function SnapshotCard({ title, icon: Icon, children, href, action }: { title: string; icon: LucideIcon; children: ReactNode; href: string; action: string }) {
  return <ChartCard title={title} icon={Icon}>{children}<Link className="button executive-card-action" href={href}>{action}<ArrowUpRight aria-hidden="true" size={14}/></Link></ChartCard>;
}

export default async function DashboardPage() {
  const supabase = await createClient(); const { data: { user } } = await supabase.auth.getUser(); const now = new Date(); const period = currentMonthExecutivePeriod(now);
  const [metaConnectionResult, ga4ConnectionResult, googleAdsSetting] = user ? await Promise.all([
    supabase.from("meta_connections").select("connection_status,ad_account_id,last_sync_at,last_sync_status").eq("user_id", user.id).maybeSingle(),
    getGa4Connection(user.id).then((data) => ({ data, error: null })).catch((error: unknown) => ({ data: null, error })),
    supabase.from("integration_settings").select("account_identifier").eq("provider", "google-ads").eq("user_id", user.id).maybeSingle()
  ]) : [{ data: null, error: null }, { data: null, error: null }, { data: null, error: null }];
  const metaConnection = metaConnectionResult.data as MetaConnection | null; const ga4Connection = ga4ConnectionResult.data;
  const [leadsCurrentResult, leadsPreviousResult, metaCurrentResult, metaPreviousResult, ga4SnapshotResult, googleAdsReport] = await Promise.all([
    supabase.from("leads").select("lead_sources(name),brands(name)", { count: "exact" }).or(salesLeadFilter).gte("occurred_at", `${period.start}T00:00:00.000Z`).lt("occurred_at", `${period.endExclusive}T00:00:00.000Z`).limit(1_000),
    supabase.from("leads").select("id", { count: "exact", head: true }).or(salesLeadFilter).gte("occurred_at", `${period.previousStart}T00:00:00.000Z`).lt("occurred_at", `${period.previousEndExclusive}T00:00:00.000Z`),
    metaConnection?.ad_account_id ? supabase.from("meta_ads_metrics").select("spend,impressions,link_clicks").eq("ad_account_id", metaConnection.ad_account_id).gte("metric_date", period.start).lt("metric_date", period.endExclusive).limit(10_000) : Promise.resolve({ data: null, error: null }),
    metaConnection?.ad_account_id ? supabase.from("meta_ads_metrics").select("spend").eq("ad_account_id", metaConnection.ad_account_id).gte("metric_date", period.previousStart).lt("metric_date", period.previousEndExclusive).limit(10_000) : Promise.resolve({ data: null, error: null }),
    user && ga4Connection?.property_id ? supabase.from("ga4_snapshots").select("generated_at,property_id,payload").eq("user_id", user.id).eq("property_id", ga4Connection.property_id).order("generated_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ga4Connection && googleAdsSetting.data?.account_identifier ? getSavedGoogleAdsReport(ga4Connection, googleAdsSetting.data.account_identifier).catch(() => null) : Promise.resolve(null)
  ]);
  const leads = (leadsCurrentResult.data ?? []).map((row) => ({ source: relationName(row.lead_sources), brand: relationName(row.brands) })) satisfies Lead[];
  const currentLeads = leadsCurrentResult.error ? null : Number(leadsCurrentResult.count ?? 0); const previousLeads = leadsPreviousResult.error ? null : Number(leadsPreviousResult.count ?? 0);
  const currentMeta = metaCurrentResult.data as MetaMetric[] | null; const previousMeta = metaPreviousResult.data as Pick<MetaMetric, "spend">[] | null;
  const spend = currentMeta ? sumExecutiveValues(currentMeta, (row) => row.spend) : null; const previousSpend = previousMeta ? sumExecutiveValues(previousMeta, (row) => row.spend) : null;
  const impressions = currentMeta ? sumExecutiveValues(currentMeta, (row) => row.impressions) : null; const linkClicks = currentMeta ? sumExecutiveValues(currentMeta, (row) => row.link_clicks) : null; const ctr = impressions !== null && linkClicks !== null && impressions > 0 ? linkClicks / impressions : null;
  const ga4Data = parseGa4Snapshot(ga4SnapshotResult.data as Ga4Snapshot | null); const ga4Current = ga4Data ? executiveGa4Period(ga4Data.trend, period.start, period.endExclusive) : { sessions: null, engagedSessions: null, engagementRate: null };
  const sessionKpi = ga4Data?.kpis.find((item) => item.key === "sessions") ?? null; const activeUsers = ga4Data?.kpis.find((item) => item.key === "activeUsers")?.value ?? null; const integrationCount = Number(Boolean(metaConnection?.connection_status === "connected")) + Number(Boolean(ga4Connection && !ga4Connection.needs_reauth)); const refresh = latest(metaConnection?.last_sync_status === "succeeded" ? metaConnection.last_sync_at : null, ga4Data?.generatedAt ?? null, googleAdsReport?.refreshed_at);
  const leadChange = executiveChange(currentLeads, previousLeads); const spendChange = executiveChange(spend, previousSpend); const conversion = executiveRate(currentLeads, ga4Current.sessions);
  const topSource = topExecutiveLabel(leads, "source"); const topBrand = topExecutiveLabel(leads, "brand"); const summary = executiveSummary({ leadChange, sessionChange: sessionKpi?.change ?? null, spend, topLeadSource: topSource, topBrand, metaConnected: metaConnection?.connection_status === "connected", ga4Connected: Boolean(ga4Connection && !ga4Connection.needs_reauth) });
  const hasError = [metaConnectionResult, ga4ConnectionResult, leadsCurrentResult, leadsPreviousResult, metaCurrentResult, metaPreviousResult, ga4SnapshotResult].some((result) => result.error);
  const googleAdsTotals = googleAdsReport?.campaigns.reduce((totals, row) => ({
    spend: totals.spend + row.spend,
    clicks: totals.clicks + row.clicks
  }), { spend: 0, clicks: 0 });
  return (
    <>
      <div className={styles.hero}>
        <PageHeader
          eyebrow={monthLabel(now)}
          title="Marketing overview"
          meta={
            <div className="executive-header-meta">
              <StatusBadge status={integrationCount === 2 ? "live" : "pending"}>{integrationCount} of 2 core connections active</StatusBadge>
              <span>Latest source refresh {dateTime(refresh)}</span>
            </div>
          }
          actions={<Link className="button" href="/dashboard/settings/integrations"><PlugZap aria-hidden="true" size={16}/>Manage sources</Link>}
        />
      </div>
      {hasError ? <div className="notice" role="status">Some figures could not be refreshed. Available data is shown below.</div> : null}
      <section className="executive-kpi-grid" aria-label="Monthly performance">
        <MetricCard icon={ContactRound} label="Total leads" value={number(currentLeads)} trend={leadChange}/>
        <MetricCard icon={CircleDollarSign} label="Meta Ads spend" value={currency(spend)} trend={spendChange} tone="warning"/>
        <MetricCard icon={Globe2} label="Website sessions" value={number(ga4Current.sessions)} trend={sessionKpi?.change ?? null}/>
        <MetricCard icon={UsersRound} label="Website lead conversion rate" value={percent(conversion)}/>
      </section>
      <section className="section">
        <ChartCard title="Performance summary" icon={Sparkles}>
          {summary.length ? <ul className="executive-summary-list">{summary.map((statement) => <li key={statement}>{statement}</li>)}</ul> : <p className="analytics-empty-inline">Connect a source to see a performance summary.</p>}
          <Link className="button executive-card-action" href="/dashboard/analytics">View analytics<ArrowUpRight aria-hidden="true" size={14}/></Link>
        </ChartCard>
      </section>
      <section className={styles.sources} aria-label="Source details">
        <SnapshotCard title="Website" icon={Globe2} href="/dashboard/analytics?source=ga4" action="Open Google Analytics">
          <dl className="executive-snapshot-metrics">
            <div><dt>Sessions</dt><dd>{number(ga4Current.sessions)}</dd></div>
            <div><dt>Active users</dt><dd>{number(activeUsers)}</dd></div>
            <div><dt>Engagement rate</dt><dd>{percent(ga4Current.engagementRate)}</dd></div>
            <div><dt>Trend</dt><dd>{sessionKpi?.change === null || sessionKpi?.change === undefined ? "—" : `${sessionKpi.change >= 0 ? "+" : ""}${(sessionKpi.change * 100).toFixed(1)}%`}</dd></div>
          </dl>
        </SnapshotCard>
        <SnapshotCard title="Meta Ads" icon={Megaphone} href="/dashboard/analytics?source=meta" action="Open Meta Ads">
          <dl className="executive-snapshot-metrics">
            <div><dt>Spend</dt><dd>{currency(spend)}</dd></div>
            <div><dt>Impressions</dt><dd>{number(impressions)}</dd></div>
            <div><dt>Link clicks</dt><dd>{number(linkClicks)}</dd></div>
            <div><dt>CTR</dt><dd>{percent(ctr)}</dd></div>
          </dl>
        </SnapshotCard>
        <SnapshotCard title="Carlow Google Ads" icon={BarChart3} href="/dashboard/analytics?source=google-ads" action="Open Google Ads">
          <p className={styles.period}>Last 30 complete days</p>
          {googleAdsTotals ? (
            <dl className="executive-snapshot-metrics">
              <div><dt>Spend</dt><dd>{currency(googleAdsTotals.spend)}</dd></div>
              <div><dt>Clicks</dt><dd>{number(googleAdsTotals.clicks)}</dd></div>
            </dl>
          ) : <p className={styles.period}>Open Analytics for the latest Carlow campaign report.</p>}
        </SnapshotCard>
        <SnapshotCard title="Leads" icon={ContactRound} href="/dashboard/leads" action="Open leads">
          <dl className="executive-snapshot-metrics">
            <div><dt>Total leads</dt><dd>{number(currentLeads)}</dd></div>
            <div><dt>Top source</dt><dd>{topSource ?? "—"}</dd></div>
            <div><dt>Top brand</dt><dd>{topBrand ?? "—"}</dd></div>
            <div><dt>Trend</dt><dd>{leadChange === null ? "—" : `${leadChange >= 0 ? "+" : ""}${(leadChange * 100).toFixed(1)}%`}</dd></div>
          </dl>
        </SnapshotCard>
      </section>
    </>
  );
}
