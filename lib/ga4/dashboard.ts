import { classifyPage, type PageCategory } from "./page-classification";
import { ga4DisplayText } from "./display";

export type Ga4Snapshot = { generated_at: string; property_id: string; payload: unknown };

type RecordValue = Record<string, unknown>;
type MetricName = "activeUsers" | "sessions" | "newUsers" | "engagedSessions" | "keyEvents";
export type Ga4MetricValue = number | null;

export type Ga4Kpi = { key: MetricName | "engagementRate"; label: string; value: number | null; change: number | null };
export type Ga4TrendPoint = { date: string; sessions: Ga4MetricValue; activeUsers: Ga4MetricValue; newUsers: Ga4MetricValue; engagedSessions: Ga4MetricValue; keyEvents: Ga4MetricValue };
export type Ga4Breakdown = { label: string; sessions: Ga4MetricValue; activeUsers: Ga4MetricValue; newUsers: Ga4MetricValue; engagedSessions: Ga4MetricValue; keyEvents: Ga4MetricValue };
export type Ga4LandingPage = { path: string; pageTitle: string; sessions: Ga4MetricValue; activeUsers: Ga4MetricValue; engagedSessions: Ga4MetricValue; keyEvents: Ga4MetricValue };
export type Ga4DashboardData = {
  generatedAt: string;
  propertyId: string;
  kpis: Ga4Kpi[];
  trend: Ga4TrendPoint[];
  channels: Ga4Breakdown[];
  devices: Ga4Breakdown[];
  landingPages: Ga4LandingPage[];
};
export type Ga4GeographicRow = { country: string; label: string; activeUsers: number; sessions: number; engagedSessions: number; newUsers: number; keyEvents: number };
export type Ga4GeographicData = { generatedAt: string; propertyId: string; countries: Ga4GeographicRow[]; regions: Ga4GeographicRow[]; cities: Ga4GeographicRow[] };
export type Ga4LocationPageInterest = { region: string; city: string; pagePath: string; pageTitle: string; category: PageCategory; pageViews: number; activeUsers: number; sessions: number; engagedSessions: number; keyEvents: number };
export type Ga4MarketOpportunitiesData = { generatedAt: string; propertyId: string; current: Ga4LocationPageInterest[]; previous: Ga4LocationPageInterest[] };

const metricNames: MetricName[] = ["activeUsers", "sessions", "newUsers", "engagedSessions", "keyEvents"];
const kpiLabels: Record<Ga4Kpi["key"], string> = { activeUsers: "Active users", sessions: "Sessions", newUsers: "New users", engagedSessions: "Engaged sessions", keyEvents: "Key events", engagementRate: "Engagement rate" };

function record(value: unknown): RecordValue | null { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function text(value: unknown) { return typeof value === "string" ? value : ""; }
function number(value: unknown) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }

function reportRows(report: unknown) {
  const value = record(report);
  return { rows: array(value?.rows), metricHeaders: array(value?.metricHeaders), dimensionHeaders: array(value?.dimensionHeaders) };
}

function metricIndex(metricHeaders: unknown[], name: string) { return metricHeaders.findIndex((header) => text(record(header)?.name) === name); }
function metricValue(row: unknown, index: number): Ga4MetricValue {
  const values = array(record(row)?.metricValues);
  if (index < 0) return null;
  const value = Number(record(values[index])?.value);
  return Number.isFinite(value) ? value : null;
}
function metricNumber(row: unknown, index: number) { return metricValue(row, index) ?? 0; }
function dimensionValue(row: unknown, index = 0) { return text(record(array(record(row)?.dimensionValues)[index])?.value); }

function metricsFromOverall(report: unknown) {
  const { rows, metricHeaders } = reportRows(report); const first = rows[0];
  return Object.fromEntries(metricNames.map((name) => [name, metricValue(first, metricIndex(metricHeaders, name))])) as Record<MetricName, Ga4MetricValue>;
}

function engagementRate(metrics: Record<MetricName, Ga4MetricValue>) { return metrics.sessions !== null && metrics.engagedSessions !== null && metrics.sessions > 0 ? metrics.engagedSessions / metrics.sessions : null; }
function change(current: number | null, previous: number | null) { return current !== null && previous !== null && previous !== 0 ? (current - previous) / previous : null; }

function formattedDate(value: string) {
  if (!/^\d{8}$/.test(value)) return value;
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

function breakdown(report: unknown): Ga4Breakdown[] {
  const { rows, metricHeaders } = reportRows(report);
  return rows.map((row) => ({ label: dimensionValue(row) || "Unspecified", sessions: metricValue(row, metricIndex(metricHeaders, "sessions")), activeUsers: metricValue(row, metricIndex(metricHeaders, "activeUsers")), newUsers: metricValue(row, metricIndex(metricHeaders, "newUsers")), engagedSessions: metricValue(row, metricIndex(metricHeaders, "engagedSessions")), keyEvents: metricValue(row, metricIndex(metricHeaders, "keyEvents")) })).filter((row) => row.label);
}

function landingPages(report: unknown): Ga4LandingPage[] {
  const { rows, metricHeaders } = reportRows(report);
  return rows.map((row) => ({ path: dimensionValue(row) || "Unspecified", pageTitle: dimensionValue(row, 1) || "—", sessions: metricValue(row, metricIndex(metricHeaders, "sessions")), activeUsers: metricValue(row, metricIndex(metricHeaders, "activeUsers")), engagedSessions: metricValue(row, metricIndex(metricHeaders, "engagedSessions")), keyEvents: metricValue(row, metricIndex(metricHeaders, "keyEvents")) })).filter((row) => row.path);
}

function trend(report: unknown): Ga4TrendPoint[] {
  const { rows, metricHeaders } = reportRows(report);
  return rows.map((row) => ({ date: formattedDate(dimensionValue(row)), sessions: metricValue(row, metricIndex(metricHeaders, "sessions")), activeUsers: metricValue(row, metricIndex(metricHeaders, "activeUsers")), newUsers: metricValue(row, metricIndex(metricHeaders, "newUsers")), engagedSessions: metricValue(row, metricIndex(metricHeaders, "engagedSessions")), keyEvents: metricValue(row, metricIndex(metricHeaders, "keyEvents")) })).filter((row) => row.date).sort((a, b) => a.date.localeCompare(b.date));
}

function geographicRows(report: unknown, labelIndex: number): Ga4GeographicRow[] {
  const { rows, metricHeaders } = reportRows(report);
  return rows.map((row) => ({ country: dimensionValue(row, 0), label: dimensionValue(row, labelIndex), activeUsers: metricNumber(row, metricIndex(metricHeaders, "activeUsers")), sessions: metricNumber(row, metricIndex(metricHeaders, "sessions")), engagedSessions: metricNumber(row, metricIndex(metricHeaders, "engagedSessions")), newUsers: metricNumber(row, metricIndex(metricHeaders, "newUsers")), keyEvents: metricNumber(row, metricIndex(metricHeaders, "keyEvents")) })).filter((row) => row.country && row.label);
}

function locationPageInterest(report: unknown): Ga4LocationPageInterest[] {
  const { rows, metricHeaders } = reportRows(report);
  return rows.map((row) => {
    const pagePath = ga4DisplayText(dimensionValue(row, 2), ""); const pageTitle = ga4DisplayText(dimensionValue(row, 3), "");
    return { region: ga4DisplayText(dimensionValue(row), "Unknown location"), city: ga4DisplayText(dimensionValue(row, 1), "Unknown city"), pagePath, pageTitle: ga4DisplayText(pageTitle, "Unknown"), category: classifyPage(pagePath, pageTitle), pageViews: metricNumber(row, metricIndex(metricHeaders, "screenPageViews")), activeUsers: metricNumber(row, metricIndex(metricHeaders, "activeUsers")), sessions: metricNumber(row, metricIndex(metricHeaders, "sessions")), engagedSessions: metricNumber(row, metricIndex(metricHeaders, "engagedSessions")), keyEvents: metricNumber(row, metricIndex(metricHeaders, "keyEvents")) };
  }).filter((row) => Boolean(row.pagePath || row.pageTitle !== "Unknown"));
}

export function parseGa4Snapshot(snapshot: Ga4Snapshot | null): Ga4DashboardData | null {
  if (!snapshot || !snapshot.generated_at) return null;
  const reports = array(record(snapshot.payload)?.reports);
  if (!reports.length) return null;
  const current = metricsFromOverall(reports[0]); const lastMonth = metricsFromOverall(reports[5]); const previousMonth = metricsFromOverall(reports[6]);
  const currentRate = engagementRate(current); const lastMonthRate = engagementRate(lastMonth);
  const kpis: Ga4Kpi[] = [...metricNames.map((key) => ({ key, label: kpiLabels[key], value: current[key], change: change(current[key], lastMonth[key]) })), { key: "engagementRate", label: kpiLabels.engagementRate, value: currentRate, change: change(currentRate, lastMonthRate) }];
  return { generatedAt: snapshot.generated_at, propertyId: snapshot.property_id, kpis, channels: breakdown(reports[1]), devices: breakdown(reports[2]), landingPages: landingPages(reports[3]), trend: trend(reports[4]) };
}

export function parseGa4GeographicSnapshot(snapshot: Ga4Snapshot | null): Ga4GeographicData | null {
  if (!snapshot || !snapshot.generated_at) return null;
  const reports = array(record(snapshot.payload)?.reports);
  if (reports.length < 10) return null;
  return { generatedAt: snapshot.generated_at, propertyId: snapshot.property_id, countries: geographicRows(reports[7], 0), regions: geographicRows(reports[8], 1), cities: geographicRows(reports[9], 1) };
}

export function parseGa4MarketOpportunitiesSnapshot(snapshot: Ga4Snapshot | null): Ga4MarketOpportunitiesData | null {
  if (!snapshot || !snapshot.generated_at) return null;
  const reports = array(record(snapshot.payload)?.reports);
  if (reports.length < 12) return null;
  return { generatedAt: snapshot.generated_at, propertyId: snapshot.property_id, current: locationPageInterest(reports[10]), previous: locationPageInterest(reports[11]) };
}
