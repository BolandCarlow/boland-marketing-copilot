"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { Activity, BarChart3, CircleDollarSign, Eye, MousePointerClick, Target, UsersRound } from "lucide-react";
import { ChartCard, DataTable, EmptyState, InsightCard, MetricCard, PageHeader, StatusBadge } from "../dashboard-ui";
import { META_BRAND_COLOURS, META_INSIGHT_THRESHOLDS, averageDailyMetaSpend, brandPerformance, campaignPerformance, calculateMetaTotals, filterMetaMetrics, metaDailyTrend, metaInsights, percentageChange, previousEquivalentRange, rangeForMetaPeriod, type CampaignPerformance, type MetaBrand, type MetaDateRange, type MetaMetric } from "@/lib/meta/analytics";

type MetaConnection = { status: string; adAccountId: string | null; adAccountName: string | null; lastSyncStatus: string | null; lastError: string | null };
type Period = "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "previousMonth" | "custom";
type SortKey = "campaignName" | "spend" | "impressions" | "reach" | "linkClicks" | "ctr" | "cpc" | "cpm" | "spendChange";

const periodLabels: Record<Period, string> = { today: "Today", yesterday: "Yesterday", last7: "Last 7 days", last30: "Last 30 days", thisMonth: "This month", previousMonth: "Previous month", custom: "Custom date range" };
const currency = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
const number = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 }).format(value);
const currencyPerDay = (value: number) => `${currency(value)}/day`;
const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${value.toFixed(1)}%`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" }).format(new Date(`${date}T00:00:00.000Z`));
const rangeLabel = (range: MetaDateRange) => `${dateLabel(range.start)} – ${dateLabel(range.end)}`;

function BrandBadge({ brand }: { brand: MetaBrand }) {
  const colour = META_BRAND_COLOURS[brand];
  return <span className="analytics-brand-badge" style={{ color: colour, borderColor: colour, backgroundColor: `${colour}18` }}>{brand}</span>;
}

function Change({ value }: { value: number | null }) {
  if (value === null || !Number.isFinite(value)) return <span className="analytics-change neutral">No comparison</span>;
  return <span className={`analytics-change ${value >= 0 ? "positive" : "negative"}`}>{value >= 0 ? "+" : ""}{(value * 100).toFixed(1)}% vs previous</span>;
}

function LineChart({ rows, label, format, summary, colour = "var(--accent)" }: { rows: { date: string; value: number }[]; label: string; format: (value: number) => string; summary?: number; colour?: string }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  const points = rows.map((row, index) => `${rows.length === 1 ? 0 : index / (rows.length - 1) * 100},${44 - row.value / max * 36}`).join(" ");
  return <div className="analytics-line"><strong>{format(summary ?? rows.reduce((sum, row) => sum + row.value, 0))}</strong>{rows.length ? <svg viewBox="0 0 100 48" preserveAspectRatio="none" role="img" aria-label={label}><path d={`M ${points} L 100,48 L 0,48 Z`} fill={colour} opacity=".12"/><polyline points={points} fill="none" stroke={colour} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg> : <div className="analytics-chart-empty">No live data in this period</div>}<div className="analytics-axis"><span>{rows[0] ? dateLabel(rows[0].date) : ""}</span><span>{rows.at(-1) ? dateLabel(rows.at(-1)!.date) : ""}</span></div></div>;
}

function BrandBars({ rows, field, format }: { rows: ReturnType<typeof brandPerformance>; field: "spend" | "impressions"; format: (value: number) => string }) {
  const max = Math.max(...rows.map((row) => row[field]), 1);
  return <div className="analytics-bars">{rows.map((row) => <div key={row.brand}><div className="analytics-bars-head"><BrandBadge brand={row.brand}/><strong>{format(row[field])}</strong></div><div className="analytics-bars-track"><span style={{ width: `${Math.max(3, row[field] / max * 100)}%`, background: META_BRAND_COLOURS[row.brand] }}/></div></div>)}</div>;
}

function PerformerList({ campaigns, title, format }: { campaigns: CampaignPerformance[]; title: string; format: (campaign: CampaignPerformance) => string }) {
  return <div><p className="analytics-mini-title">{title}</p>{campaigns.length ? campaigns.map((campaign) => <div className="analytics-performer" key={campaign.campaignId}><div><strong title={campaign.originalCampaignName}>{campaign.campaignName}</strong><BrandBadge brand={campaign.brand}/></div><span>{format(campaign)}</span></div>) : <p className="small">No campaigns meet the minimum volume.</p>}</div>;
}

function CampaignWatchlist({ campaigns, accountAverageCtr }: { campaigns: CampaignPerformance[]; accountAverageCtr: number | null }) {
  const flagged = campaigns.map((campaign) => {
    const reasons = [
      campaign.spend > 100 && campaign.ctr !== null && campaign.ctr < 0.8 ? "Low CTR" : null,
      campaign.spend > 100 && campaign.cpc !== null && campaign.cpc > 2.5 ? "High CPC" : null,
      campaign.impressions > 5_000 && accountAverageCtr !== null && campaign.ctr !== null && campaign.ctr < accountAverageCtr ? "CTR below account average" : null
    ].filter((reason): reason is string => Boolean(reason));
    return { campaign, reasons };
  }).filter((item) => item.reasons.length).sort((left, right) => right.campaign.spend - left.campaign.spend);
  return <ChartCard title="Campaign Performance Watchlist" description="Campaigns with CTR, CPC, or impression signals worth reviewing." icon={Activity}>{flagged.length ? <div className="insight-stack">{flagged.map(({ campaign, reasons }) => <div className="analytics-performer" key={campaign.campaignId}><div><strong title={campaign.originalCampaignName}>{campaign.campaignName}</strong><BrandBadge brand={campaign.brand}/><span className="small">{reasons.join(" · ")}</span></div><span>{currency(campaign.spend)} · CTR {percent(campaign.ctr)} · CPC {currency(campaign.cpc)} · {number(campaign.impressions)} impressions</span></div>)}</div> : <p className="small">No campaigns meet the current watchlist criteria.</p>}</ChartCard>;
}

function PerformanceSections({ campaigns, accountAverageCtr }: { campaigns: CampaignPerformance[]; accountAverageCtr: number | null }) {
  const topCtr = [...campaigns].filter((campaign) => campaign.impressions >= META_INSIGHT_THRESHOLDS.minimumImpressionsForCtr).sort((a, b) => (b.ctr ?? 0) - (a.ctr ?? 0)).slice(0, 3);
  const topImpressions = [...campaigns].sort((a, b) => b.impressions - a.impressions).slice(0, 3);
  const lowCpc = [...campaigns].filter((campaign) => campaign.clicks > 0 && campaign.cpc !== null).sort((a, b) => (a.cpc ?? Infinity) - (b.cpc ?? Infinity)).slice(0, 3);
  return <section className="analytics-performers"><ChartCard title="Top performers" description="Minimum volumes keep tiny campaigns from being overemphasised." icon={Target}><div className="analytics-performer-columns"><PerformerList title="Best CTR" campaigns={topCtr} format={(campaign) => percent(campaign.ctr)}/><PerformerList title="Highest impressions" campaigns={topImpressions} format={(campaign) => number(campaign.impressions)}/><PerformerList title="Lowest CPC" campaigns={lowCpc} format={(campaign) => currency(campaign.cpc)}/></div></ChartCard><CampaignWatchlist campaigns={campaigns} accountAverageCtr={accountAverageCtr}/></section>;
}

function CampaignDetail({ campaign, rows, range }: { campaign: CampaignPerformance; rows: MetaMetric[]; range: MetaDateRange }) {
  const trend = metaDailyTrend(rows.filter((row) => row.externalCampaignId === campaign.campaignId), "spend");
  return <div><strong>{campaign.campaignName}</strong><span>{rangeLabel(range)} · {number(campaign.impressions)} impressions · {number(campaign.reach)} reach · {number(campaign.clicks)} clicks · {currency(campaign.spend)} spend</span><span>CTR {percent(campaign.ctr)} · CPC {currency(campaign.cpc)} · CPM {currency(campaign.cpm)}</span><div className="analytics-drill-chart"><LineChart rows={trend} label={`${campaign.campaignName} daily spend`} format={currency}/></div><span>Previous period: {currency(campaign.previous.spend)} spend. Ad set and ad-level data are not stored.</span></div>;
}

export function MetaAnalyticsDashboard({ connection, metrics, today, dataError }: { connection: MetaConnection | null; metrics: MetaMetric[]; today: string; dataError: string | null }) {
  const [tab, setTab] = useState<"meta" | "ga4">("meta");
  const [period, setPeriod] = useState<Period>("last30");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "spend", direction: "desc" });
  const range = period === "custom" && customStart && customEnd ? { start: customStart, end: customEnd } : rangeForMetaPeriod(period === "custom" ? "last30" : period, today);
  const previousRange = previousEquivalentRange(range);
  const currentRows = filterMetaMetrics(metrics, range);
  const previousRows = filterMetaMetrics(metrics, previousRange);
  const totals = useMemo(() => calculateMetaTotals(currentRows), [currentRows]);
  const averageDailySpend = averageDailyMetaSpend(totals.spend, range);
  const previousTotals = useMemo(() => calculateMetaTotals(previousRows), [previousRows]);
  const campaigns = useMemo(() => campaignPerformance(currentRows, previousRows), [currentRows, previousRows]);
  const brands = useMemo(() => brandPerformance(campaigns), [campaigns]);
  const insights = useMemo(() => metaInsights(campaigns, brands), [campaigns, brands]);
  const sortedCampaigns = useMemo(() => [...campaigns].sort((left, right) => {
    const a = left[sort.key] ?? -Infinity; const b = right[sort.key] ?? -Infinity;
    const comparison = typeof a === "string" && typeof b === "string" ? a.localeCompare(b, "en") : Number(a) - Number(b);
    return sort.direction === "asc" ? comparison : -comparison;
  }), [campaigns, sort]);
  const changeSort = (key: SortKey) => setSort((current) => current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: key === "campaignName" ? "asc" : "desc" });

  if (!connection || connection.status !== "connected" || !connection.adAccountId) return <><PageHeader eyebrow="Analytics" title="Live marketing intelligence" description="Connect Meta Ads to bring live campaign performance into Analytics."/><section className="section"><EmptyState icon={BarChart3} title="Connect Meta Ads to view Analytics" description="A selected Meta ad account is required before campaign performance can be shown." action={<Link className="button primary" href="/dashboard/settings/integrations/meta-ads">Open Meta integration</Link>}/></section></>;

  const campaignColumns: Array<[SortKey, string]> = [["campaignName", "Campaign"], ["spend", "Spend"], ["impressions", "Impr."], ["reach", "Reach"], ["linkClicks", "Link clicks"], ["ctr", "CTR"], ["cpc", "CPC"], ["cpm", "CPM"], ["spendChange", "Change"]];
  const metaContent = !metrics.length ? <section className="section"><EmptyState icon={BarChart3} title="Sync Meta Ads to load campaign performance" description="This connected ad account has no scoped live metrics yet. Run Sync Now after applying the analytics migration." action={<Link className="button primary" href="/dashboard/settings/integrations/meta-ads">Open Meta integration</Link>}/></section> : !currentRows.length ? <section className="section"><EmptyState icon={BarChart3} title="No Meta data for this date range" description="Choose another reporting period to review live campaign performance."/></section> : <><section className="analytics-kpi-grid" aria-label="Meta Ads KPIs"><MetricCard icon={CircleDollarSign} label="Total Spend" value={currency(totals.spend)} detail={rangeLabel(range)} trend={percentageChange(totals.spend, previousTotals.spend)} tone="warning"/><MetricCard icon={CircleDollarSign} label="Average Daily Spend" value={currencyPerDay(averageDailySpend)} detail="Average across calendar days" tone="warning"/><MetricCard icon={Eye} label="Impressions" value={number(totals.impressions)} trend={percentageChange(totals.impressions, previousTotals.impressions)}/><MetricCard icon={UsersRound} label="Reach" value={number(totals.reach)} trend={percentageChange(totals.reach, previousTotals.reach)} tone="success"/><MetricCard icon={MousePointerClick} label="Link clicks" value={number(totals.linkClicks)} trend={percentageChange(totals.linkClicks, previousTotals.linkClicks)}/><MetricCard icon={Activity} label="CTR" value={percent(totals.ctr)} trend={percentageChange(totals.ctr ?? 0, previousTotals.ctr ?? 0)}/><MetricCard icon={CircleDollarSign} label="CPC" value={currency(totals.cpc)} trend={percentageChange(totals.cpc ?? 0, previousTotals.cpc ?? 0)} tone="muted"/><MetricCard icon={CircleDollarSign} label="CPM" value={currency(totals.cpm)} trend={percentageChange(totals.cpm ?? 0, previousTotals.cpm ?? 0)} tone="muted"/></section>
    <section className="analytics-chart-grid"><ChartCard title="Total Spend" description="Total Meta spend during selected period." icon={CircleDollarSign}><LineChart rows={metaDailyTrend(currentRows, "spend")} label="Daily spend trend over the selected period" format={currency}/></ChartCard><ChartCard title="Average Daily Spend" description="Average spend per day during the selected period." icon={CircleDollarSign}><LineChart rows={metaDailyTrend(currentRows, "spend")} label="Average daily spend trend over the selected period" format={currencyPerDay} summary={averageDailySpend}/></ChartCard><ChartCard title="CTR trend" description="Weighted campaign CTR by day" icon={Activity}><LineChart rows={metaDailyTrend(currentRows, "ctr")} label="Daily CTR trend" format={percent} colour="#2f6d9d"/></ChartCard><ChartCard title="Brand Performance" description="Impressions by brand" icon={Eye}><BrandBars rows={brands} field="impressions" format={number}/></ChartCard></section>
    <section className="section"><ChartCard title="Campaign performance" description="Live campaign-level daily metrics grouped for the selected period." icon={BarChart3} action={<span className="small">Ad set and ad-level data are unavailable.</span>}><DataTable label="Meta campaign performance"><thead><tr>{campaignColumns.map(([key, label]) => <th key={key}><button type="button" onClick={() => changeSort(key)}>{label}{sort.key === key ? sort.direction === "asc" ? " ↑" : " ↓" : ""}</button></th>)}</tr></thead><tbody>{(showAll ? sortedCampaigns : sortedCampaigns.slice(0, 10)).map((campaign) => <Fragment key={campaign.campaignId}><tr className="analytics-campaign-row" onClick={() => setExpandedId((current) => current === campaign.campaignId ? null : campaign.campaignId)}><td title={campaign.originalCampaignName}><strong>{campaign.campaignName}</strong><BrandBadge brand={campaign.brand}/><span className="small">{campaign.campaignStatus ?? "Status unavailable"}</span></td><td>{currency(campaign.spend)}</td><td>{number(campaign.impressions)}</td><td>{number(campaign.reach)}</td><td>{number(campaign.linkClicks)}</td><td>{percent(campaign.ctr)}</td><td>{currency(campaign.cpc)}</td><td>{currency(campaign.cpm)}</td><td><Change value={campaign.spendChange}/></td></tr>{expandedId === campaign.campaignId ? <tr className="analytics-drilldown"><td colSpan={9}><CampaignDetail campaign={campaign} rows={currentRows} range={range}/></td></tr> : null}</Fragment>)}</tbody></DataTable>{campaigns.length > 10 ? <button type="button" className="button" onClick={() => setShowAll((current) => !current)}>{showAll ? "Show fewer campaigns" : "View all campaigns"}</button> : null}</ChartCard></section>
    <section className="analytics-brand-grid"><ChartCard title="Brand Performance" description="Live aggregate campaign metrics, sorted by spend." icon={UsersRound}><DataTable label="Meta brand performance"><thead><tr><th>Brand</th><th>Spend</th><th>Impr.</th><th>Reach</th><th>Link clicks</th><th>CTR</th></tr></thead><tbody>{brands.map((brand) => <tr key={brand.brand}><td><BrandBadge brand={brand.brand}/></td><td>{currency(brand.spend)}</td><td>{number(brand.impressions)}</td><td>{number(brand.reach)}</td><td>{number(brand.linkClicks)}</td><td>{percent(brand.ctr)}</td></tr>)}</tbody></DataTable><BrandBars rows={brands} field="impressions" format={number}/></ChartCard><ChartCard title="Automatic insights" description="Deterministic observations from current live data." icon={Activity}>{insights.length ? <div className="insight-stack">{insights.map((insight) => <InsightCard key={insight} title={insight} evidence="Based on the selected period and the documented minimum-volume thresholds." icon={Activity} label="Live insight"/>)}</div> : <p className="small">There is not enough meaningful live volume to generate a supported insight.</p>}<p className="analytics-thresholds">Thresholds: €{META_INSIGHT_THRESHOLDS.minimumSpendForAttention}+ spend and {number(META_INSIGHT_THRESHOLDS.minimumImpressionsForCtr)}+ impressions for CTR comparisons.</p></ChartCard></section>
    <PerformanceSections campaigns={campaigns} accountAverageCtr={totals.ctr}/></>;

  return <><PageHeader eyebrow="Analytics" title="Meta Ads performance" description="Live campaign reporting for the selected Meta ad account." meta={<StatusBadge status="live">Live Meta data</StatusBadge>}/><div className="analytics-tabs" role="tablist" aria-label="Analytics sources"><button type="button" role="tab" aria-selected={tab === "meta"} className={tab === "meta" ? "active" : ""} onClick={() => setTab("meta")}>Meta Ads</button><button type="button" role="tab" aria-selected={tab === "ga4"} className={tab === "ga4" ? "active" : ""} onClick={() => setTab("ga4")}>Google Analytics</button></div>{tab === "meta" ? <><div className="analytics-toolbar"><div><strong>{rangeLabel(range)}</strong><span>Connected account: {connection.adAccountName ?? connection.adAccountId}</span></div><div className="analytics-periods">{(Object.keys(periodLabels) as Period[]).map((value) => <button type="button" key={value} className={period === value ? "active" : ""} onClick={() => setPeriod(value)}>{periodLabels[value]}</button>)}</div></div>{period === "custom" ? <div className="analytics-custom-range"><label>From<input type="date" value={customStart} max={today} onChange={(event) => setCustomStart(event.target.value)}/></label><label>To<input type="date" value={customEnd} min={customStart || undefined} max={today} onChange={(event) => setCustomEnd(event.target.value)}/></label></div> : null}{dataError ? <div className="notice" role="alert">Analytics could not load live Meta metrics: {dataError}</div> : null}{connection.lastSyncStatus === "failed" ? <div className="notice" role="alert">The most recent Meta sync failed{connection.lastError ? `: ${connection.lastError}` : "."}</div> : null}{metaContent}</> : <section className="section"><EmptyState icon={BarChart3} title="Google Analytics is moving here next" description="GA4 remains available in its current overview and integration locations while its Analytics workspace is prepared."/></section>}</>;
}
