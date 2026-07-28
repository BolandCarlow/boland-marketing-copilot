export const SOCIAL_BRANDS = ["Skoda", "Volvo", "Peugeot", "Mazda"] as const;
export type SocialBrand = (typeof SOCIAL_BRANDS)[number];
export type SocialPlatform = "facebook" | "instagram";
export type SocialRange = { start: string; end: string };
export type SocialTrendMetric = "reach" | "impressions" | "engagements" | "followers" | "videoViews";

export type SocialProfileSnapshot = { id: string; connectionId: string; platform: SocialPlatform; snapshotDate: string; followers: number | null; newFollowers: number | null; unfollows: number | null; profileVisits: number | null; reach: number | null; impressions: number | null; engagements: number | null; videoViews: number | null };
export type SocialPost = { id: string; connectionId: string; platform: SocialPlatform; externalPostId: string; permalink: string | null; mediaType: string | null; thumbnailUrl: string | null; caption: string | null; publishedAt: string | null; assignedBrand: SocialBrand | null; reach: number | null; impressions: number | null; engagements: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; videoViews: number | null; metricDate: string };

const finite = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const dateAtUtc = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const normalise = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-IE");

export function classifySocialBrand(input: { profileName?: string | null; caption?: string | null; hashtags?: string | null; linkedUrl?: string | null; assignedBrand?: string | null }): SocialBrand | null {
  const explicitlyAssigned = SOCIAL_BRANDS.find((brand) => normalise(brand) === normalise(input.assignedBrand ?? ""));
  if (explicitlyAssigned) return explicitlyAssigned;
  const text = normalise([input.profileName, input.caption, input.hashtags, input.linkedUrl].filter(Boolean).join(" "));
  if (/\bskoda\b/.test(text)) return "Skoda";
  if (/\bvolvo\b/.test(text)) return "Volvo";
  if (/\bpeugeot\b/.test(text)) return "Peugeot";
  if (/\bmazda\b/.test(text)) return "Mazda";
  return null;
}

export function socialRangeForPeriod(period: "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "previousMonth", today: string): SocialRange {
  const reference = dateAtUtc(today); const start = new Date(reference); const end = new Date(reference);
  if (period === "yesterday") start.setUTCDate(start.getUTCDate() - 1), end.setUTCDate(end.getUTCDate() - 1);
  if (period === "last7") start.setUTCDate(start.getUTCDate() - 6);
  if (period === "last30") start.setUTCDate(start.getUTCDate() - 29);
  if (period === "thisMonth") start.setUTCDate(1);
  if (period === "previousMonth") start.setUTCDate(1), start.setUTCMonth(start.getUTCMonth() - 1), end.setUTCDate(0);
  return { start: isoDate(start), end: isoDate(end) };
}

export function previousSocialRange(range: SocialRange): SocialRange {
  const start = dateAtUtc(range.start); const end = dateAtUtc(range.end); const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  const previousEnd = new Date(start); previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd); previousStart.setUTCDate(previousEnd.getUTCDate() - days + 1);
  return { start: isoDate(previousStart), end: isoDate(previousEnd) };
}

export const inSocialRange = <T extends { snapshotDate?: string; metricDate?: string }>(rows: readonly T[], range: SocialRange) => rows.filter((row) => {
  const date = row.snapshotDate ?? row.metricDate ?? "";
  return date >= range.start && date <= range.end;
});

export function socialEngagementRate(engagements: number, reach: number | null, impressions: number | null) {
  if (reach !== null && reach > 0) return engagements / reach * 100;
  if (impressions !== null && impressions > 0) return engagements / impressions * 100;
  return null;
}

export type SocialTotals = { followers: number | null; newFollowers: number | null; unfollows: number | null; netFollowerGrowth: number | null; profileVisits: number | null; reach: number; impressions: number; engagements: number; videoViews: number; engagementRate: number | null };

function latestFollowers(rows: readonly SocialProfileSnapshot[]) {
  const latest = new Map<string, SocialProfileSnapshot>();
  for (const row of rows) {
    const current = latest.get(row.connectionId);
    if (!current || row.snapshotDate > current.snapshotDate) latest.set(row.connectionId, row);
  }
  return [...latest.values()];
}

export function socialTotals(rows: readonly SocialProfileSnapshot[]): SocialTotals {
  const latest = latestFollowers(rows);
  const followers = latest.some((row) => row.followers !== null) ? latest.reduce((total, row) => total + finite(row.followers), 0) : null;
  const canCalculateGrowth = rows.some((row) => row.newFollowers !== null || row.unfollows !== null);
  const newFollowers = canCalculateGrowth ? rows.reduce((total, row) => total + finite(row.newFollowers), 0) : null;
  const unfollows = canCalculateGrowth ? rows.reduce((total, row) => total + finite(row.unfollows), 0) : null;
  const profileVisits = rows.some((row) => row.profileVisits !== null) ? rows.reduce((total, row) => total + finite(row.profileVisits), 0) : null;
  const reach = rows.reduce((total, row) => total + finite(row.reach), 0); const impressions = rows.reduce((total, row) => total + finite(row.impressions), 0); const engagements = rows.reduce((total, row) => total + finite(row.engagements), 0); const videoViews = rows.reduce((total, row) => total + finite(row.videoViews), 0);
  return { followers, newFollowers, unfollows, netFollowerGrowth: canCalculateGrowth ? finite(newFollowers) - finite(unfollows) : null, profileVisits, reach, impressions, engagements, videoViews, engagementRate: socialEngagementRate(engagements, reach || null, impressions || null) };
}

export function socialDailyTrend(rows: readonly SocialProfileSnapshot[], metric: SocialTrendMetric) {
  const grouped = new Map<string, SocialProfileSnapshot[]>();
  for (const row of rows) grouped.set(row.snapshotDate, [...(grouped.get(row.snapshotDate) ?? []), row]);
  return [...grouped.entries()].map(([date, values]) => {
    const totals = socialTotals(values);
    return { date, value: metric === "followers" ? totals.followers : metric === "videoViews" ? totals.videoViews : totals[metric] };
  }).sort((left, right) => left.date.localeCompare(right.date));
}

export type SocialBrandPerformance = { brand: SocialBrand; postsPublished: number; reach: number; impressions: number; engagements: number; engagementRate: number | null; videoViews: number; followerGrowth: number | null };
export function socialBrandPerformance(posts: readonly SocialPost[]): SocialBrandPerformance[] {
  return SOCIAL_BRANDS.map((brand) => {
    const rows = posts.filter((post) => post.assignedBrand === brand);
    const postIds = new Set(rows.map((post) => post.externalPostId)); const reach = rows.reduce((total, row) => total + finite(row.reach), 0); const impressions = rows.reduce((total, row) => total + finite(row.impressions), 0); const engagements = rows.reduce((total, row) => total + finite(row.engagements), 0); const videoViews = rows.reduce((total, row) => total + finite(row.videoViews), 0);
    return { brand, postsPublished: postIds.size, reach, impressions, engagements, engagementRate: socialEngagementRate(engagements, reach || null, impressions || null), videoViews, followerGrowth: null };
  }).sort((left, right) => right.reach - left.reach || left.brand.localeCompare(right.brand, "en"));
}

export function rankedSocialPosts(posts: readonly SocialPost[], metric: "engagements" | "engagementRate" | "reach" | "impressions" | "videoViews") {
  const latest = new Map<string, SocialPost>();
  for (const post of posts) {
    const key = `${post.platform}:${post.externalPostId}`; const current = latest.get(key);
    if (!current || post.metricDate > current.metricDate) latest.set(key, post);
  }
  const value = (post: SocialPost) => metric === "engagementRate" ? socialEngagementRate(finite(post.engagements), post.reach, post.impressions) ?? -1 : finite(post[metric]);
  return [...latest.values()].sort((left, right) => value(right) - value(left) || (right.publishedAt ?? "").localeCompare(left.publishedAt ?? ""));
}

export const socialThumbnail = (post: Pick<SocialPost, "thumbnailUrl">) => post.thumbnailUrl?.trim() || null;
export const socialPercentageChange = (current: number | null, previous: number | null) => current !== null && previous !== null && previous !== 0 ? (current - previous) / previous : null;
export const socialDashboardAvailability = (connected: boolean, snapshotCount: number, postCount: number) => !connected ? "connection" : snapshotCount + postCount > 0 ? "ready" : "awaiting-data";
