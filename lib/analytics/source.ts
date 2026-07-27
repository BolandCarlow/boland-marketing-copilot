export const ANALYTICS_SOURCES = ["meta", "ga4"] as const;
export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[number];

export function analyticsSource(value: string | undefined): AnalyticsSource {
  return value === "ga4" ? "ga4" : "meta";
}
