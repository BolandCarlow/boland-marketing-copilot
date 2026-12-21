import "server-only";
import { sign } from "node:crypto";
import { unstable_cache } from "next/cache";
import { dateBefore, stockDate } from "@/lib/stock/model";

const trendsFeed = "https://trends.google.com/trending/rss?geo=IE";
const tokenUrl = "https://oauth2.googleapis.com/token";
const weekSeconds = 604_800;

type Period = { start: string; end: string };
type SearchRow = { keys?: string[]; clicks?: number; impressions?: number };
export type SearchSignal = { name: string; clicks: number; impressions: number };
type SearchFailure = "not-connected" | "access-required" | "configuration-required" | "unavailable";
export type SearchSection = { state: "current" | SearchFailure; rows: SearchSignal[] };

class SearchConsoleError extends Error {
  constructor(readonly state: SearchFailure) {
    super(state);
  }
}

export function searchDemandPeriod(now = new Date()): Period {
  // Wait for Search Console's final data before using a full Monday–Sunday week.
  const readyThrough = dateBefore(stockDate(now), 4);
  const end = dateBefore(readyThrough, new Date(readyThrough).getUTCDay());
  return { start: dateBefore(end, 6), end };
}

export const isMotoringSearch = (term: string) => /\b(?:used cars?|new cars?|electric cars?|hybrid cars?|car (?:finance|dealers?|tax|sales|prices)|nct (?:booking|test|centre)|car trade[- ]in|vehicle registration|ev (?:grant|charging|range)|volvo|skoda|peugeot|mazda|karoq|kodiaq|octavia|xc[469]0|cx[- ]?[358]0?)\b/i.test(term.normalize("NFD").replace(/\p{Diacritic}/gu, ""));

export function parseIrishTrends(feed: string) {
  if (!/<rss[\s>]/i.test(feed) || !/<\/channel>/i.test(feed)) throw new Error("The Google Trends feed is unavailable.");
  const items = feed.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  const titles = Array.from(items, ([, item]) => {
    const text = item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "";
    return text.replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();
  });
  return [...new Set(titles.filter(isMotoringSearch))].slice(0, 10);
}

const cachedTrends = unstable_cache(async (_week: string) => {
  const response = await fetch(trendsFeed, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
  if (!response.ok) throw new Error("The Google Trends feed could not be reached.");
  return { terms: parseIrishTrends(await response.text()), checkedAt: new Date().toISOString() };
}, ["search-demand-irish-trends-v2"], { revalidate: 86_400 });

function searchConsoleConfig() {
  const property = process.env.SEARCH_CONSOLE_PROPERTY?.trim();
  const credentials = process.env.SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON?.trim();
  return property && credentials ? { property, credentials } : null;
}

async function searchConsoleAccessToken(credentials: string) {
  let signedAssertion: string;
  try {
    const { client_email, private_key } = JSON.parse(credentials) as { client_email?: string; private_key?: string };
    if (!client_email || !private_key) throw new Error("Incomplete service account.");
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const assertion = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: tokenUrl, iat: now, exp: now + 3600
    })}`;
    const signature = sign("RSA-SHA256", Buffer.from(assertion), private_key).toString("base64url");
    signedAssertion = `${assertion}.${signature}`;
  } catch {
    throw new SearchConsoleError("configuration-required");
  }
  const response = await fetch(tokenUrl, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion }),
    signal: AbortSignal.timeout(6_000), cache: "no-store"
  });
  if ([400, 401, 403].includes(response.status)) throw new SearchConsoleError("configuration-required");
  if (!response.ok) throw new SearchConsoleError("unavailable");
  const { access_token } = await response.json() as { access_token?: string };
  if (!access_token) throw new Error("Search Console authorization returned no token.");
  return access_token;
}

async function reportFailure(response: Response): Promise<SearchFailure> {
  if ([400, 401, 404].includes(response.status)) return "configuration-required";
  if (response.status !== 403) return "unavailable";
  const body = await response.json().catch(() => null) as {
    error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] };
  } | null;
  const reasons = [...(body?.error?.errors ?? []), ...(body?.error?.details ?? [])].map(item => item.reason ?? "");
  if (reasons.some(reason => /quota|rate.?limit/i.test(reason))) return "unavailable";
  if (reasons.some(reason => /service_disabled|accessNotConfigured|insufficientPermissions/i.test(reason))) return "configuration-required";
  return "access-required";
}

async function searchConsoleReport(property: string, token: string, period: Period, scope: "overall" | "generativeAi") {
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const response = await fetch(url, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      startDate: period.start, endDate: period.end, type: "web", scope, dataState: "final",
      dimensions: [scope === "generativeAi" ? "page" : "query"],
      dimensionFilterGroups: [{ filters: [{ dimension: "country", operator: "equals", expression: "irl" }] }],
      rowLimit: 150
    }),
    signal: AbortSignal.timeout(8_000), cache: "no-store"
  });
  if (!response.ok) throw new SearchConsoleError(await reportFailure(response));
  const data = await response.json() as { rows?: SearchRow[] };
  return (data.rows ?? []).flatMap(({ keys, clicks, impressions }) => {
    const name = keys?.[0]?.trim();
    return name && typeof clicks === "number" && typeof impressions === "number" && clicks >= 0 && impressions > 0
      ? [{ name, clicks, impressions }] : [];
  }).sort((a, b) => b.impressions - a.impressions).slice(0, 12);
}

const cachedSearchConsole = unstable_cache(async (property: string, period: Period, scope: "overall" | "generativeAi") => {
  const config = searchConsoleConfig();
  if (!config || config.property !== property) throw new Error("Search Console is not configured.");
  const token = await searchConsoleAccessToken(config.credentials);
  return searchConsoleReport(property, token, period, scope);
}, ["search-demand-search-console-v1"], { revalidate: weekSeconds });

async function searchConsoleSection(period: Period, scope: "overall" | "generativeAi"): Promise<SearchSection> {
  const config = searchConsoleConfig();
  if (!config) return { state: "not-connected", rows: [] };
  try {
    return { state: "current", rows: await cachedSearchConsole(config.property, period, scope) };
  } catch (error) {
    return { state: error instanceof SearchConsoleError ? error.state : "unavailable", rows: [] };
  }
}

export async function getWeeklySearchDemand(now = new Date()) {
  const period = searchDemandPeriod(now);
  const [trendResult, google, ai] = await Promise.all([
    cachedTrends(period.end).catch(() => null), searchConsoleSection(period, "overall"), searchConsoleSection(period, "generativeAi")
  ]);
  return { period, trends: trendResult, google, ai };
}
