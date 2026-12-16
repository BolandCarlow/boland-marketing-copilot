import "server-only";
import { marketplaces, normalize, type MarketCoverage, type Marketplace, type MarketListing } from "./model";

const hosts: Record<Marketplace, string> = {
  DoneDeal: "donedeal.ie",
  Carzone: "carzone.ie",
  CarsIreland: "carsireland.ie"
};
const limit = 12_000_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, length = 120) {
  return typeof value === "string" ? value.trim().slice(0, length) : "";
}

function number(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function parseListing(row: unknown): MarketListing | null {
  if (!isObject(row) || !marketplaces.some(source => source === row.source) || row.currency !== "EUR") return null;
  const source = row.source as Marketplace;
  const make = text(row.make);
  const model = text(row.model);
  const dealer = text(row.dealer);
  const askingPrice = number(row.askingPrice, 1000, 2_000_000);
  const condition = row.condition === "New" || row.condition === "Used" || row.condition === "Demo" ? row.condition : null;
  if (!make || !model || !dealer || !askingPrice || !condition || row.sellerType !== "dealer") return null;
  let url;
  try {
    url = new URL(text(row.url, 700));
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
      ![hosts[source], `www.${hosts[source]}`].includes(url.hostname)) return null;
    url.hash = "";
    url.search = "";
  } catch {
    return null;
  }
  return {
    source, url: url.href, dealer, make, model, condition, askingPrice,
    vehicleId: normalize(text(row.vin) || text(row.registration)),
    year: number(row.year, 1900, new Date().getUTCFullYear() + 1),
    trim: text(row.trim), fuel: text(row.fuel), transmission: text(row.transmission), body: text(row.body),
    kilometres: number(row.kilometres, 0, 2_000_000),
    features: Array.isArray(row.features) ? row.features.slice(0, 30).map(value => text(value, 90)).filter(Boolean) : []
  };
}

export async function fetchStockMarket(now: Date): Promise<{ listings: MarketListing[]; coverage: MarketCoverage[] }> {
  const endpoint = process.env.STOCK_MARKET_FEED_URL;
  const empty = (state: MarketCoverage["state"]) => ({
    listings: [],
    coverage: marketplaces.map(source => ({ source, state, listings: 0 }))
  });
  if (!endpoint) return empty("not-connected");

  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password) return empty("unavailable");
    const token = process.env.STOCK_MARKET_FEED_TOKEN;
    const response = await fetch(url, {
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) return empty("unavailable");
    const decoder = new TextDecoder();
    const reader = response.body.getReader();
    const chunks: string[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return empty("unavailable");
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const payload: unknown = JSON.parse(chunks.join(""));
    if (!isObject(payload) || !Array.isArray(payload.listings) || !isObject(payload.sources)) return empty("unavailable");
    const reports = payload.sources;
    const activeSources = marketplaces.filter(source => {
      const checkedAt = Date.parse(text(reports[source]));
      return Number.isFinite(checkedAt) && checkedAt <= now.getTime() + 300_000 && now.getTime() - checkedAt <= 36 * 3_600_000;
    });
    const listings: MarketListing[] = [];
    const counts = new Map<Marketplace, Set<string>>();
    for (const row of payload.listings) {
      const listing = parseListing(row);
      if (!listing || !activeSources.includes(listing.source)) continue;
      const links = counts.get(listing.source) ?? new Set<string>();
      if (links.has(listing.url)) continue;
      links.add(listing.url);
      counts.set(listing.source, links);
      listings.push(listing);
    }
    const coverage = marketplaces.map(source => ({
      source, state: activeSources.includes(source) ? "current" as const : "unavailable" as const,
      listings: counts.get(source)?.size ?? 0
    }));
    return { listings, coverage };
  } catch {
    return empty("unavailable");
  }
}
