"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Activity, BarChart3, CircleDollarSign, Eye, MousePointerClick, TrendingUp } from "lucide-react";
import { ChartCard, DataTable, EmptyState, MetricCard, PageHeader, StatusBadge } from "../dashboard-ui";
import { META_TREND_METRICS, averageDailyMetaSpend, brandPerformance, calculateMetaTotals, campaignNeedsAttention, campaignPerformance, filterMetaMetrics, formatMetaTrendDate, formatMetaTrendValue, metaDailyBreakdown, metaTrendAxisTicks, percentageChange, previousEquivalentRange, rangeForMetaPeriod, type CampaignPerformance, type MetaBrand, type MetaDateRange, type MetaMetric, type MetaTrendMetric } from "@/lib/meta/analytics";

type MetaConnection = { status: string; adAccountId: string | null; adAccountName: string | null; lastSyncStatus: string | null; lastError: string | null };
type Period = "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "previousMonth" | "custom";
type TrendMetric = MetaTrendMetric;
type SortKey = "campaignName" | "brand" | "spend" | "impressions" | "linkClicks" | "ctr" | "cpc" | "reach" | "cpm";

const periodLabels: Record<Period, string> = { today: "Today", yesterday: "Yesterday", last7: "Last 7 days", last30: "Last 30 days", thisMonth: "This month", previousMonth: "Previous month", custom: "Custom date range" };
const trendLabels: Record<TrendMetric, string> = { spend: "Spend", impressions: "Impressions", linkClicks: "Link Clicks", ctr: "CTR" };
const campaignColumns: Array<[SortKey, string]> = [["campaignName", "Campaign"], ["brand", "Brand"], ["spend", "Spend"], ["impressions", "Impressions"], ["linkClicks", "Link Clicks"], ["ctr", "CTR"], ["cpc", "CPC"], ["reach", "Reach"], ["cpm", "CPM"]];
const currency = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
const currencyPerDay = (value: number) => `${currency(value)}/day`;
const number = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 }).format(value);
const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${value.toFixed(1)}%`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" }).format(new Date(`${date}T00:00:00.000Z`));
const rangeLabel = (range: MetaDateRange) => `${dateLabel(range.start)} – ${dateLabel(range.end)}`;

function BrandBadge({ brand }: { brand: MetaBrand }) {
  return <span className="analytics-brand-badge">{brand}</span>;
}

function CampaignName({ campaign }: { campaign: CampaignPerformance }) {
  return <div className="analytics-campaign-title" title={campaign.originalCampaignName}><strong>{campaign.campaignName}</strong><BrandBadge brand={campaign.brand}/></div>;
}

function TrendChart({ rows, metric, summary }: { rows: { date: string; value: number }[]; metric: TrendMetric; summary: number | null }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const width = 720; const height = 286; const plot = { left: 64, right: 22, top: 18, bottom: 38 };
  const ticks = metaTrendAxisTicks(rows.map((row) => row.value));
  const maximum = ticks[0] ?? 0; const plotWidth = width - plot.left - plot.right; const plotHeight = height - plot.top - plot.bottom;
  const dates = rows.map((row) => Date.parse(`${row.date}T00:00:00.000Z`));
  const firstDate = dates[0] ?? 0; const lastDate = dates.at(-1) ?? firstDate;
  const xFor = (index: number) => rows.length === 1 ? plot.left + plotWidth / 2 : lastDate > firstDate ? plot.left + (dates[index] - firstDate) / (lastDate - firstDate) * plotWidth : plot.left + index / (rows.length - 1) * plotWidth;
  const yFor = (value: number) => maximum > 0 ? plot.top + (maximum - Math.max(0, value)) / maximum * plotHeight : plot.top + plotHeight;
  const points = rows.map((row, index) => ({ ...row, x: xFor(index), y: yFor(row.value) }));
  const linePath = points.length < 2 ? "" : `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} ${points.slice(1, -1).map((point, index) => { const next = points[index + 2]; return `Q ${point.x.toFixed(2)} ${point.y.toFixed(2)} ${((point.x + next.x) / 2).toFixed(2)} ${((point.y + next.y) / 2).toFixed(2)}`; }).join(" ")} L ${points.at(-1)!.x.toFixed(2)} ${points.at(-1)!.y.toFixed(2)}`;
  const areaPath = points.length > 1 ? `${linePath} L ${points.at(-1)!.x.toFixed(2)} ${plot.top + plotHeight} L ${points[0].x.toFixed(2)} ${plot.top + plotHeight} Z` : "";
  const labelEvery = Math.max(1, Math.ceil((points.length - 1) / 4));
  const activePoint = hoveredIndex === null ? null : points[hoveredIndex] ?? null;
  const tooltipLeft = activePoint ? Math.min(86, Math.max(14, activePoint.x / width * 100)) : 0;
  const tooltipTop = activePoint ? activePoint.y / height * 100 : 0;
  const tooltipBelow = activePoint ? activePoint.y < plot.top + 52 : false;

  return <div className="analytics-trend"><strong>{formatMetaTrendValue(metric, summary)}</strong>{rows.length ? <div className="analytics-trend-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${trendLabels[metric]} trend`} onPointerLeave={() => setHoveredIndex(null)}>{ticks.map((tick) => { const y = yFor(tick); return <g key={tick}><line className="analytics-trend-gridline" x1={plot.left} x2={width - plot.right} y1={y} y2={y}/><text className="analytics-trend-y-label" x={plot.left - 10} y={y + 4} textAnchor="end">{formatMetaTrendValue(metric, tick)}</text></g>; })}{points.length > 1 ? <path className="analytics-trend-area" d={areaPath}/> : null}{points.length > 1 ? <path className="analytics-trend-line" d={linePath}/> : null}{points.map((point, index) => <g key={point.date} className="analytics-trend-point" tabIndex={0} role="img" aria-label={`${formatMetaTrendDate(point.date)}: ${trendLabels[metric]} ${formatMetaTrendValue(metric, point.value)}`} onPointerEnter={() => setHoveredIndex(index)} onFocus={() => setHoveredIndex(index)} onBlur={() => setHoveredIndex((current) => current === index ? null : current)}><circle className="analytics-trend-point-hit" cx={point.x} cy={point.y} r="12"/><circle cx={point.x} cy={point.y} r={hoveredIndex === index ? 4.2 : 3.1}/></g>)}{points.map((point, index) => index === 0 || index === points.length - 1 || index % labelEvery === 0 ? <text key={`${point.date}-label`} className="analytics-trend-x-label" x={point.x} y={height - 12} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}>{formatMetaTrendDate(point.date, true)}</text> : null)}</svg>{activePoint ? <div className={`analytics-trend-tooltip${tooltipBelow ? " below" : ""}`} role="tooltip" aria-live="polite" style={{ left: `${tooltipLeft}%`, top: `${tooltipTop}%` }}><span>{formatMetaTrendDate(activePoint.date)}</span><strong>{trendLabels[metric]}: {formatMetaTrendValue(metric, activePoint.value)}</strong></div> : null}</div> : <p className="analytics-chart-empty">No daily data is available for this period.</p>}</div>;
}

function DailyBreakdown({ rows }: { rows: ReturnType<typeof metaDailyBreakdown> }) {
  const [showAll, setShowAll] = useState(false);
  const visibleRows = showAll ? rows : rows.slice(0, 7);
  return <details className="analytics-daily-breakdown"><summary>Daily breakdown</summary><DataTable label="Meta daily performance breakdown"><thead><tr><th>Date</th><th>Spend</th><th>Impressions</th><th>Link Clicks</th><th>CTR</th></tr></thead><tbody>{visibleRows.map((row) => <tr key={row.date}><td>{formatMetaTrendDate(row.date)}</td><td>{formatMetaTrendValue("spend", row.spend)}</td><td>{formatMetaTrendValue("impressions", row.impressions)}</td><td>{formatMetaTrendValue("linkClicks", row.linkClicks)}</td><td>{formatMetaTrendValue("ctr", row.ctr)}</td></tr>)}</tbody></DataTable>{rows.length > 7 ? <button type="button" className="button analytics-view-toggle" onClick={() => setShowAll((current) => !current)}>{showAll ? "Show fewer days" : "View all days"}</button> : null}</details>;
}

export function MetaAnalyticsDashboard({ connection, metrics, today, dataError }: { connection: MetaConnection | null; metrics: MetaMetric[]; today: string; dataError: string | null }) {
  const [period, setPeriod] = useState<Period>("last30");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [trendMetric, setTrendMetric] = useState<TrendMetric>("spend");
  const [campaignSearch, setCampaignSearch] = useState("");
  const [showAllCampaigns, setShowAllCampaigns] = useState(false);
  const [showAllBrands, setShowAllBrands] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "spend", direction: "desc" });
  const range = period === "custom" && customStart && customEnd ? { start: customStart, end: customEnd } : rangeForMetaPeriod(period === "custom" ? "last30" : period, today);
  const previousRange = previousEquivalentRange(range);
  const currentRows = filterMetaMetrics(metrics, range);
  const previousRows = filterMetaMetrics(metrics, previousRange);
  const totals = useMemo(() => calculateMetaTotals(currentRows), [currentRows]);
  const previousTotals = useMemo(() => calculateMetaTotals(previousRows), [previousRows]);
  const campaigns = useMemo(() => campaignPerformance(currentRows, previousRows), [currentRows, previousRows]);
  const brands = useMemo(() => brandPerformance(campaigns), [campaigns]);
  const averageDailySpend = averageDailyMetaSpend(totals.spend, range);
  const attention = useMemo(() => campaignNeedsAttention(campaigns, totals.ctr), [campaigns, totals.ctr]);
  const dailyRows = useMemo(() => metaDailyBreakdown(currentRows), [currentRows]);
  const trendRows = useMemo(() => dailyRows.map((row) => ({ date: row.date, value: row[trendMetric] })), [dailyRows, trendMetric]);
  const trendSummary = trendMetric === "spend" ? totals.spend : trendMetric === "impressions" ? totals.impressions : trendMetric === "linkClicks" ? totals.linkClicks : totals.ctr;
  const previousTrendSummary = trendMetric === "spend" ? previousTotals.spend : trendMetric === "impressions" ? previousTotals.impressions : trendMetric === "linkClicks" ? previousTotals.linkClicks : previousTotals.ctr;
  const summaryStatements = useMemo(() => {
    const statements = [`Meta spend was ${currency(totals.spend)} during the selected period.`];
    const topImpressions = [...brands].sort((left, right) => right.impressions - left.impressions)[0];
    const strongestCtr = [...brands].filter((brand) => brand.ctr !== null).sort((left, right) => (right.ctr ?? 0) - (left.ctr ?? 0))[0];
    if (topImpressions?.impressions) statements.push(`${topImpressions.brand} generated the most impressions.`);
    if (strongestCtr?.ctr !== null && strongestCtr) statements.push(`${strongestCtr.brand} achieved the strongest CTR.`);
    if (totals.cpc !== null && totals.cpc < 0.5) statements.push(`Average CPC remained below ${currency(0.5)}.`);
    if (attention.length) statements.push(`${attention.length} active campaign${attention.length === 1 ? "" : "s"} need attention.`);
    return statements.slice(0, 4);
  }, [attention.length, brands, totals.cpc, totals.spend]);
  const filteredCampaigns = useMemo(() => campaigns.filter((campaign) => campaign.campaignName.toLocaleLowerCase("en-IE").includes(campaignSearch.trim().toLocaleLowerCase("en-IE"))), [campaignSearch, campaigns]);
  const sortedCampaigns = useMemo(() => [...filteredCampaigns].sort((left, right) => {
    const a = left[sort.key] ?? -Infinity; const b = right[sort.key] ?? -Infinity;
    const comparison = typeof a === "string" && typeof b === "string" ? a.localeCompare(b, "en") : Number(a) - Number(b);
    return sort.direction === "asc" ? comparison : -comparison;
  }), [filteredCampaigns, sort]);
  const visibleCampaigns = showAllCampaigns ? sortedCampaigns : sortedCampaigns.slice(0, 10);
  const visibleBrands = showAllBrands ? brands : brands.slice(0, 6);
  const changeSort = (key: SortKey) => setSort((current) => current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: key === "campaignName" || key === "brand" ? "asc" : "desc" });
  const sortMark = (key: SortKey) => sort.key === key ? sort.direction === "asc" ? " ↑" : " ↓" : "";
  const trendChange = percentageChange(trendSummary ?? 0, previousTrendSummary ?? 0);

  if (!connection || connection.status !== "connected" || !connection.adAccountId) return <><PageHeader eyebrow="Analytics" title="Meta Ads performance" description="Connect Meta Ads to bring active campaign performance into Analytics."/><section className="section"><EmptyState icon={BarChart3} title="Connect Meta Ads to view Analytics" description="A selected Meta ad account is required before campaign performance can be shown." action={<Link className="button primary" href="/dashboard/settings/integrations/meta-ads">Open Meta integration</Link>}/></section></>;
  if (!metrics.length) return <><PageHeader eyebrow="Analytics" title="Meta Ads performance" description="Live campaign reporting for the selected Meta ad account." meta={<StatusBadge status="live">Live Meta data</StatusBadge>}/><section className="section"><EmptyState icon={BarChart3} title="Sync Meta Ads to load campaign performance" description="This connected ad account has no active campaign metrics yet. Run Sync Now after applying the analytics migration." action={<Link className="button primary" href="/dashboard/settings/integrations/meta-ads">Open Meta integration</Link>}/></section></>;

  return <><PageHeader eyebrow="Analytics" title="Meta Ads performance" description="A focused view of active campaign performance." meta={<StatusBadge status="live">Live Meta data</StatusBadge>}/><div className="analytics-toolbar"><div><strong>{rangeLabel(range)}</strong><span>Connected account: {connection.adAccountName ?? connection.adAccountId}</span></div><div className="analytics-periods">{(Object.keys(periodLabels) as Period[]).map((value) => <button type="button" key={value} className={period === value ? "active" : ""} onClick={() => setPeriod(value)}>{periodLabels[value]}</button>)}</div></div>{period === "custom" ? <div className="analytics-custom-range"><label>From<input type="date" value={customStart} max={today} onChange={(event) => setCustomStart(event.target.value)}/></label><label>To<input type="date" value={customEnd} min={customStart || undefined} max={today} onChange={(event) => setCustomEnd(event.target.value)}/></label></div> : null}{dataError ? <div className="notice" role="alert">Analytics could not load live Meta metrics: {dataError}</div> : null}{connection.lastSyncStatus === "failed" ? <div className="notice" role="alert">The most recent Meta sync failed{connection.lastError ? `: ${connection.lastError}` : "."}</div> : null}{!currentRows.length ? <section className="section"><EmptyState icon={BarChart3} title="No Meta data for this date range" description="Choose another reporting period to review active campaign performance."/></section> : <><section className="analytics-summary" aria-label="Meta summary"><div><p className="analytics-summary-label">Meta summary</p><h2>Selected-period overview</h2></div><ul>{summaryStatements.map((statement) => <li key={statement}>{statement}</li>)}</ul></section><section className="analytics-kpi-grid" aria-label="Core Meta KPIs"><MetricCard icon={CircleDollarSign} label="Total Spend" value={currency(totals.spend)} trend={percentageChange(totals.spend, previousTotals.spend)} tone="warning"/><MetricCard icon={TrendingUp} label="Average Daily Spend" value={currencyPerDay(averageDailySpend)} trend={percentageChange(averageDailySpend, averageDailyMetaSpend(previousTotals.spend, previousRange))} tone="warning"/><MetricCard icon={Eye} label="Impressions" value={number(totals.impressions)} trend={percentageChange(totals.impressions, previousTotals.impressions)}/><MetricCard icon={MousePointerClick} label="Link Clicks" value={number(totals.linkClicks)} trend={percentageChange(totals.linkClicks, previousTotals.linkClicks)}/><MetricCard icon={Activity} label="CTR" value={percent(totals.ctr)} trend={percentageChange(totals.ctr ?? 0, previousTotals.ctr ?? 0)}/><MetricCard icon={CircleDollarSign} label="CPC" value={currency(totals.cpc)} trend={percentageChange(totals.cpc ?? 0, previousTotals.cpc ?? 0)} tone="muted"/></section><section className="section"><ChartCard title="Meta Performance Trend" description="Daily active-campaign performance for the selected period." icon={TrendingUp} action={<div className="analytics-segmented" aria-label="Trend metric">{META_TREND_METRICS.map((metric) => <button type="button" key={metric} className={trendMetric === metric ? "active" : ""} onClick={() => setTrendMetric(metric)}>{trendLabels[metric]}</button>)}</div>}><TrendChart rows={trendRows} metric={trendMetric} summary={trendSummary}/><p className="analytics-trend-comparison">{trendChange === null ? "— versus previous equivalent period" : `${trendChange >= 0 ? "+" : ""}${(trendChange * 100).toFixed(1)}% versus previous equivalent period`}</p><DailyBreakdown rows={dailyRows}/></ChartCard></section><section className="section"><ChartCard title="Brand Comparison" description="Active campaign performance by classified brand, sorted by spend." icon={BarChart3}><DataTable label="Meta brand comparison"><thead><tr><th>Brand</th><th>Spend</th><th>Impressions</th><th>Link Clicks</th><th>CTR</th><th>CPC</th><th>Share of Spend</th></tr></thead><tbody>{visibleBrands.map((brand) => <tr key={brand.brand}><td><BrandBadge brand={brand.brand}/></td><td>{currency(brand.spend)}</td><td>{number(brand.impressions)}</td><td>{number(brand.linkClicks)}</td><td>{percent(brand.ctr)}</td><td>{currency(brand.cpc)}</td><td>{percent(brand.spendShare === null ? null : brand.spendShare * 100)}</td></tr>)}</tbody></DataTable>{brands.length > 6 ? <button type="button" className="button analytics-view-toggle" onClick={() => setShowAllBrands((current) => !current)}>{showAllBrands ? "Show fewer brands" : "View all brands"}</button> : null}</ChartCard></section><section className="section"><ChartCard title="Campaign Performance" description="Active campaign metrics for the selected reporting period." icon={BarChart3} action={<label className="analytics-search">Search campaigns<input value={campaignSearch} onChange={(event) => { setCampaignSearch(event.target.value); setShowAllCampaigns(false); }} placeholder="Search campaign name"/></label>}><DataTable label="Meta campaign performance"><thead><tr>{campaignColumns.map(([key, label]) => <th key={key}><button type="button" onClick={() => changeSort(key)}>{label}{sortMark(key)}</button></th>)}</tr></thead><tbody>{visibleCampaigns.map((campaign) => <tr key={campaign.campaignId}><td><CampaignName campaign={campaign}/></td><td><BrandBadge brand={campaign.brand}/></td><td>{currency(campaign.spend)}</td><td>{number(campaign.impressions)}</td><td>{number(campaign.linkClicks)}</td><td>{percent(campaign.ctr)}</td><td>{currency(campaign.cpc)}</td><td>{number(campaign.reach)}</td><td>{currency(campaign.cpm)}</td></tr>)}</tbody></DataTable>{!visibleCampaigns.length ? <p className="analytics-empty-inline">No active campaigns match this search.</p> : filteredCampaigns.length > 10 ? <button type="button" className="button analytics-view-toggle" onClick={() => setShowAllCampaigns((current) => !current)}>{showAllCampaigns ? "Show fewer campaigns" : "View all campaigns"}</button> : null}</ChartCard></section><section className="section"><ChartCard title="Needs Attention" description="Active campaigns meeting meaningful CTR, CPC, impression, or click-volume rules." icon={Activity}>{attention.length ? <div className="analytics-attention-list">{attention.slice(0, 5).map(({ campaign, reasons }) => <article key={campaign.campaignId} className="analytics-attention-item"><CampaignName campaign={campaign}/><p>{reasons[0]}</p><span>{currency(campaign.spend)} · CTR {percent(campaign.ctr)} · CPC {currency(campaign.cpc)}</span></article>)}</div> : <p className="analytics-empty-inline">No active campaigns require immediate attention.</p>}</ChartCard></section></>}</>;
}
