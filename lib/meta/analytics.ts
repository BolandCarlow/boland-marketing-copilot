export const META_BRANDS = ["Volvo", "Škoda", "Peugeot", "Mazda", "Used Cars", "Aftersales", "Corporate", "Other"] as const;
export type MetaBrand = (typeof META_BRANDS)[number];

export const META_BRAND_COLOURS: Record<MetaBrand, string> = {
  Volvo: "#2f6d9d",
  Škoda: "#3e7d55",
  Peugeot: "#74a9d8",
  Mazda: "#a64b4b",
  "Used Cars": "#4b5563",
  Aftersales: "#b7791f",
  Corporate: "#7357a0",
  Other: "#8a8a8a"
};

/** Minimum volumes used by deterministic performance insights. */
export const META_INSIGHT_THRESHOLDS = {
  attentionSpend: 100,
  attentionLowCtr: 0.8,
  attentionHighCpc: 2.5,
  attentionImpressions: 5_000,
  materialLinkClickDeclineRatio: 0.7
} as const;

export type MetaMetric = {
  id: string;
  externalCampaignId: string;
  campaignName: string;
  campaignStatus: string | null;
  metricDate: string;
  impressions: number;
  reach: number;
  clicks: number;
  spend: number;
  linkClicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  updatedAt: string | null;
};

export type MetaTotals = {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  linkClicks: number;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
};

export type MetaDateRange = { start: string; end: string };

export const META_TREND_METRICS = ["spend", "impressions", "linkClicks", "ctr"] as const;
export type MetaTrendMetric = (typeof META_TREND_METRICS)[number];

export type MetaDailyBreakdown = {
  date: string;
  spend: number;
  impressions: number;
  linkClicks: number;
  ctr: number;
};

export type CampaignPerformance = MetaTotals & {
  campaignId: string;
  campaignName: string;
  campaignStatus: string | null;
  brand: MetaBrand;
  originalCampaignName: string;
  previous: MetaTotals;
  spendChange: number | null;
};

export type BrandPerformance = MetaTotals & {
  brand: MetaBrand;
  spendShare: number | null;
  previous: MetaTotals;
  ctrChange: number | null;
};

export type CampaignAttention = {
  campaign: CampaignPerformance;
  reasons: string[];
};

const finite = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const dateAtUtc = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);

export function cleanCampaignName(value: string) {
  return value.replace(/[_|]+/g, " ").replace(/\s{2,}/g, " ").trim() || "Unnamed campaign";
}

function normalise(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-IE");
}

/** Used-vehicle terms are tested before manufacturer terms so Used Škoda stays Used Cars. */
export function classifyMetaCampaign(value: string): MetaBrand {
  const name = normalise(value);
  if (/\b(used|pre\s*-?\s*owned|approved\s+used|used\s+cars?|stock\s+clearance|non\s*-?\s*franchise)\b/.test(name)) return "Used Cars";
  if (/\b(after\s*sales|aftersales|service|parts|workshop|mot|tyres?)\b/.test(name)) return "Aftersales";
  if (/\b(corporate|boland\s+group|boland\s+carlow|group\s+brand)\b/.test(name)) return "Corporate";
  if (/\bvolvo\b/.test(name)) return "Volvo";
  if (/\bskoda\b/.test(name)) return "Škoda";
  if (/\bpeugeot\b/.test(name)) return "Peugeot";
  if (/\bmazda\b/.test(name)) return "Mazda";
  return "Other";
}

export function deduplicateMetaMetrics(rows: readonly MetaMetric[]) {
  const unique = new Map<string, MetaMetric>();
  for (const row of rows) {
    const key = `${row.externalCampaignId}:${row.metricDate}`;
    const current = unique.get(key);
    if (!current || (row.updatedAt ?? "") > (current.updatedAt ?? "")) unique.set(key, row);
  }
  return [...unique.values()];
}

export function filterMetaMetricsForAdAccount<T extends { adAccountId: string | null }>(rows: readonly T[], adAccountId: string) {
  return rows.filter((row) => row.adAccountId === adAccountId);
}

export function rangeForMetaPeriod(period: "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "previousMonth", today: string): MetaDateRange {
  const reference = dateAtUtc(today);
  const end = new Date(reference);
  const start = new Date(reference);
  if (period === "yesterday") start.setUTCDate(start.getUTCDate() - 1), end.setUTCDate(end.getUTCDate() - 1);
  if (period === "last7") start.setUTCDate(start.getUTCDate() - 6);
  if (period === "last30") start.setUTCDate(start.getUTCDate() - 29);
  if (period === "thisMonth") start.setUTCDate(1);
  if (period === "previousMonth") {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 1);
    end.setUTCDate(0);
  }
  return { start: isoDate(start), end: isoDate(end) };
}

export function previousEquivalentRange(range: MetaDateRange): MetaDateRange {
  const start = dateAtUtc(range.start);
  const end = dateAtUtc(range.end);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const previousEnd = new Date(start); previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd); previousStart.setUTCDate(previousStart.getUTCDate() - days + 1);
  return { start: isoDate(previousStart), end: isoDate(previousEnd) };
}

/** Calendar days are intentional: days without spend still count in the average. */
export function calendarDaysInMetaRange(range: MetaDateRange) {
  const start = dateAtUtc(range.start);
  const end = dateAtUtc(range.end);
  const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  return Number.isFinite(days) && days > 0 ? days : 0;
}

export function averageDailyMetaSpend(totalSpend: number, range: MetaDateRange) {
  const days = calendarDaysInMetaRange(range);
  return days > 0 && Number.isFinite(totalSpend) ? totalSpend / days : 0;
}

export function filterMetaMetrics(rows: readonly MetaMetric[], range: MetaDateRange) {
  return deduplicateMetaMetrics(rows).filter((row) => row.metricDate >= range.start && row.metricDate <= range.end);
}

export function calculateMetaTotals(rows: readonly MetaMetric[]): MetaTotals {
  const totals = rows.reduce((current, row) => ({
    spend: current.spend + finite(row.spend), impressions: current.impressions + finite(row.impressions), reach: current.reach + finite(row.reach),
    clicks: current.clicks + finite(row.clicks), linkClicks: current.linkClicks + finite(row.linkClicks)
  }), { spend: 0, impressions: 0, reach: 0, clicks: 0, linkClicks: 0 });
  return {
    ...totals,
    ctr: totals.impressions > 0 ? totals.linkClicks / totals.impressions * 100 : null,
    cpc: totals.linkClicks > 0 ? totals.spend / totals.linkClicks : null,
    cpm: totals.impressions > 0 ? totals.spend / totals.impressions * 1_000 : null
  };
}

function combineMetaTotals(rows: readonly MetaTotals[]): MetaTotals {
  const totals = rows.reduce((current, row) => ({
    spend: current.spend + row.spend, impressions: current.impressions + row.impressions, reach: current.reach + row.reach,
    clicks: current.clicks + row.clicks, linkClicks: current.linkClicks + row.linkClicks
  }), { spend: 0, impressions: 0, reach: 0, clicks: 0, linkClicks: 0 });
  return {
    ...totals,
    ctr: totals.impressions > 0 ? totals.linkClicks / totals.impressions * 100 : null,
    cpc: totals.linkClicks > 0 ? totals.spend / totals.linkClicks : null,
    cpm: totals.impressions > 0 ? totals.spend / totals.impressions * 1_000 : null
  };
}

export function percentageChange(current: number, previous: number) {
  return previous > 0 ? (current - previous) / previous : null;
}

export function campaignPerformance(currentRows: readonly MetaMetric[], previousRows: readonly MetaMetric[]) {
  const previousByCampaign = new Map<string, MetaMetric[]>();
  for (const row of previousRows) previousByCampaign.set(row.externalCampaignId, [...(previousByCampaign.get(row.externalCampaignId) ?? []), row]);
  const currentByCampaign = new Map<string, MetaMetric[]>();
  for (const row of currentRows) currentByCampaign.set(row.externalCampaignId, [...(currentByCampaign.get(row.externalCampaignId) ?? []), row]);
  return [...currentByCampaign.entries()].map(([campaignId, rows]) => {
    const sample = rows[0]; const totals = calculateMetaTotals(rows); const previous = calculateMetaTotals(previousByCampaign.get(campaignId) ?? []);
    return {
      campaignId, campaignName: cleanCampaignName(sample.campaignName), originalCampaignName: sample.campaignName,
      campaignStatus: sample.campaignStatus, brand: classifyMetaCampaign(sample.campaignName), ...totals, previous,
      spendChange: percentageChange(totals.spend, previous.spend)
    } satisfies CampaignPerformance;
  }).sort((left, right) => right.spend - left.spend || left.campaignName.localeCompare(right.campaignName, "en"));
}

export function brandPerformance(campaigns: readonly CampaignPerformance[]) {
  const grouped = new Map<MetaBrand, CampaignPerformance[]>();
  for (const campaign of campaigns) grouped.set(campaign.brand, [...(grouped.get(campaign.brand) ?? []), campaign]);
  const totalSpend = campaigns.reduce((sum, campaign) => sum + campaign.spend, 0);
  return [...grouped.entries()].map(([brand, rows]) => {
    const totals = combineMetaTotals(rows); const previous = combineMetaTotals(rows.map((row) => row.previous));
    return { brand, ...totals, previous, spendShare: totalSpend > 0 ? totals.spend / totalSpend : null, ctrChange: percentageChange(totals.ctr ?? 0, previous.ctr ?? 0) } satisfies BrandPerformance;
  }).sort((left, right) => right.spend - left.spend || left.brand.localeCompare(right.brand, "en"));
}

/** Daily data is shared by the chart and the expandable daily breakdown. */
export function metaDailyBreakdown(rows: readonly MetaMetric[]): MetaDailyBreakdown[] {
  const grouped = new Map<string, MetaMetric[]>();
  for (const row of rows) grouped.set(row.metricDate, [...(grouped.get(row.metricDate) ?? []), row]);
  return [...grouped.entries()].map(([date, values]) => {
    const totals = calculateMetaTotals(values);
    return { date, spend: totals.spend, impressions: totals.impressions, linkClicks: totals.linkClicks, ctr: totals.ctr ?? 0 };
  }).sort((left, right) => left.date.localeCompare(right.date));
}

export function metaDailyTrend(rows: readonly MetaMetric[], metric: MetaTrendMetric) {
  return metaDailyBreakdown(rows).map((row) => ({ date: row.date, value: row[metric] }));
}

export function formatMetaTrendValue(metric: MetaTrendMetric, value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  const safeValue = Number(value);
  if (!Number.isFinite(safeValue)) return "—";
  if (metric === "spend") return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(safeValue);
  if (metric === "ctr") return `${safeValue.toFixed(1)}%`;
  return new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 }).format(safeValue);
}

export function formatMetaTrendDate(date: string, compact = false) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IE", compact ? { day: "numeric", month: "short", timeZone: "Europe/Dublin" } : { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" }).format(parsed);
}

/** Returns a compact, zero-based scale with human-friendly tick intervals. */
export function metaTrendAxisTicks(values: readonly number[]) {
  const maximum = Math.max(0, ...values.filter((value) => Number.isFinite(value)));
  if (maximum === 0) return [0];
  const rawStep = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const top = Math.ceil(maximum / step) * step;
  const ticks: number[] = [];
  for (let value = top; value >= 0; value -= step) ticks.push(Number(value.toFixed(10)));
  return ticks;
}

export function campaignNeedsAttention(campaigns: readonly CampaignPerformance[], accountAverageCtr: number | null): CampaignAttention[] {
  return campaigns.map((campaign) => {
    const linkClicksDeclined = campaign.previous.linkClicks > 0 && campaign.linkClicks / campaign.previous.linkClicks <= META_INSIGHT_THRESHOLDS.materialLinkClickDeclineRatio;
    const reasons = [
      campaign.spend >= META_INSIGHT_THRESHOLDS.attentionSpend && campaign.ctr !== null && campaign.ctr < META_INSIGHT_THRESHOLDS.attentionLowCtr ? "Low CTR" : null,
      campaign.spend >= META_INSIGHT_THRESHOLDS.attentionSpend && campaign.cpc !== null && campaign.cpc > META_INSIGHT_THRESHOLDS.attentionHighCpc ? "High CPC" : null,
      campaign.impressions >= META_INSIGHT_THRESHOLDS.attentionImpressions && accountAverageCtr !== null && campaign.ctr !== null && campaign.ctr < accountAverageCtr ? "CTR below account average" : null,
      linkClicksDeclined ? "Link clicks declined versus the previous period" : null
    ].filter((reason): reason is string => Boolean(reason));
    return { campaign, reasons };
  }).filter((item) => item.reasons.length).sort((left, right) => right.campaign.spend - left.campaign.spend || left.campaign.campaignName.localeCompare(right.campaign.campaignName, "en"));
}
