import type { Ga4Breakdown, Ga4DashboardData, Ga4MetricValue, Ga4TrendPoint } from "./dashboard";

export const GA4_TREND_METRICS = ["sessions", "activeUsers", "newUsers", "engagedSessions", "keyEvents"] as const;
export type Ga4TrendMetric = (typeof GA4_TREND_METRICS)[number];

export function ga4AnalyticsAvailability(connected: boolean, data: Ga4DashboardData | null) {
  return !connected ? "connection" : !data ? "snapshot" : "ready";
}

export function ga4EngagementRate(engagedSessions: Ga4MetricValue, sessions: Ga4MetricValue) {
  return engagedSessions !== null && sessions !== null && sessions > 0 ? engagedSessions / sessions : null;
}

export function formatGa4Value(value: Ga4MetricValue, kind: "number" | "percent" = "number") {
  if (value === null || !Number.isFinite(value)) return "—";
  return kind === "percent" ? `${(value * 100).toFixed(1)}%` : new Intl.NumberFormat("en-IE", { maximumFractionDigits: 0 }).format(value);
}

export function formatGa4TrendDate(date: string, compact = false) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IE", compact ? { day: "numeric", month: "short", timeZone: "Europe/Dublin" } : { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" }).format(parsed);
}

export function ga4TrendRows(data: Ga4DashboardData, metric: Ga4TrendMetric) {
  return data.trend.map((row) => ({ date: row.date, value: row[metric] }));
}

export function ga4AxisTicks(values: readonly Ga4MetricValue[]) {
  const maximum = Math.max(0, ...values.filter((value): value is number => value !== null && Number.isFinite(value)));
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

export function sortedGa4Channels(rows: readonly Ga4Breakdown[]) {
  return [...rows].sort((left, right) => (right.sessions ?? -1) - (left.sessions ?? -1) || left.label.localeCompare(right.label, "en"));
}

function sumAvailable(rows: readonly Ga4Breakdown[], key: Exclude<keyof Ga4Breakdown, "label">) {
  const values = rows.map((row) => row[key]).filter((value): value is number => value !== null && Number.isFinite(value));
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}

/** Keeps the device view predictable even when GA4 returns uncommon categories. */
export function ga4DeviceBreakdown(rows: readonly Ga4Breakdown[]) {
  return ["Mobile", "Desktop", "Tablet", "Other"].map((label) => {
    const included = rows.filter((row) => {
      const value = row.label.toLocaleLowerCase("en");
      return label === "Other" ? !["mobile", "desktop", "tablet"].includes(value) : value === label.toLocaleLowerCase("en");
    });
    return { label, sessions: sumAvailable(included, "sessions"), activeUsers: sumAvailable(included, "activeUsers"), newUsers: sumAvailable(included, "newUsers"), engagedSessions: sumAvailable(included, "engagedSessions"), keyEvents: sumAvailable(included, "keyEvents") } satisfies Ga4Breakdown;
  });
}

export function ga4TopStatement(data: Ga4DashboardData) {
  return sortedGa4Channels(data.channels).find((row) => row.sessions !== null && row.sessions > 0)?.label ?? null;
}

export function ga4TrendPointValue(point: Ga4TrendPoint, metric: Ga4TrendMetric) {
  const value = point[metric];
  return value !== null && Number.isFinite(value) ? value : null;
}
