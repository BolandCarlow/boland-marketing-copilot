export const ANALYTICS_SOURCES = ["meta", "google-ads", "ga4", "social"] as const;
export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[number];

export function analyticsSource(value: string | undefined): AnalyticsSource {
  return value === "google-ads" || value === "ga4" || value === "social" ? value : "meta";
}
