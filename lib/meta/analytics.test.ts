import assert from "node:assert/strict";
import test from "node:test";
import {
  averageDailyMetaSpend,
  brandPerformance,
  campaignNeedsAttention,
  campaignPerformance,
  calendarDaysInMetaRange,
  calculateMetaTotals,
  classifyMetaCampaign,
  deduplicateMetaMetrics,
  filterMetaMetricsForAdAccount,
  filterMetaMetrics,
  formatMetaTrendDate,
  formatMetaTrendValue,
  metaDailyBreakdown,
  metaDailyTrend,
  metaTrendAxisTicks,
  percentageChange,
  previousEquivalentRange,
  type MetaMetric
} from "./analytics.ts";
import { isMetaCampaignActive, metaCampaignLifecycle } from "./campaign-status.ts";

const metric = (changes: Partial<MetaMetric> = {}): MetaMetric => ({
  id: "1", externalCampaignId: "campaign-1", campaignName: "Škoda Enyaq", campaignStatus: "active", metricDate: "2026-07-20",
  impressions: 1_000, reach: 800, clicks: 50, spend: 100, linkClicks: 40, ctr: 5, cpc: 2, cpm: 100, updatedAt: "2026-07-21T10:00:00Z", ...changes
});

test("classifies campaigns case-insensitively and keeps used Škoda as Used Cars", () => {
  assert.equal(classifyMetaCampaign("USED ŠKODA OCTAVIA"), "Used Cars");
  assert.equal(classifyMetaCampaign("Volvo EX30 Launch"), "Volvo");
  assert.equal(classifyMetaCampaign("Peugeot AfterSales Service"), "Aftersales");
});

test("aggregates KPIs with safe cost calculations", () => {
  const totals = calculateMetaTotals([metric(), metric({ id: "2", externalCampaignId: "campaign-2", spend: 50, clicks: 0, linkClicks: 0, impressions: 0 })]);
  assert.equal(totals.spend, 150); assert.equal(totals.cpc, 3.75); assert.equal(totals.ctr, 4);
  assert.equal(calculateMetaTotals([metric({ spend: 0, linkClicks: 0, impressions: 0 })]).cpc, null);
  assert.equal(percentageChange(100, 0), null);
});

test("filters exact dates and compares the previous equivalent period", () => {
  assert.deepEqual(previousEquivalentRange({ start: "2026-07-20", end: "2026-07-26" }), { start: "2026-07-13", end: "2026-07-19" });
  assert.equal(filterMetaMetrics([metric({ metricDate: "2026-07-19" }), metric({ id: "2", metricDate: "2026-07-20" })], { start: "2026-07-20", end: "2026-07-26" }).length, 1);
});

test("calculates average daily spend over every calendar day in the selected range", () => {
  assert.equal(calendarDaysInMetaRange({ start: "2026-07-01", end: "2026-07-30" }), 30);
  assert.equal(averageDailyMetaSpend(1791.03, { start: "2026-07-01", end: "2026-07-30" }), 59.701);
  assert.equal(averageDailyMetaSpend(0, { start: "2026-07-01", end: "2026-07-30" }), 0);
  assert.equal(averageDailyMetaSpend(100, { start: "2026-07-30", end: "2026-07-01" }), 0);
});

test("uses the latest duplicate campaign-day row once", () => {
  const rows = deduplicateMetaMetrics([metric({ spend: 10, updatedAt: "2026-07-20T10:00:00Z" }), metric({ id: "2", spend: 20, updatedAt: "2026-07-21T10:00:00Z" })]);
  assert.equal(rows.length, 1); assert.equal(rows[0].spend, 20);
});

test("does not include metrics from a different selected ad account after server filtering", () => {
  const selectedAccount = "act_1";
  const rows = filterMetaMetricsForAdAccount([{ adAccountId: "act_1", value: metric() }, { adAccountId: "act_2", value: metric({ id: "2" }) }], selectedAccount);
  assert.equal(rows.length, 1); assert.equal(rows[0].value.id, "1");
});

test("only Meta campaigns with an ACTIVE effective status are eligible for Analytics", () => {
  assert.equal(isMetaCampaignActive("ACTIVE", "PAUSED"), true);
  assert.equal(isMetaCampaignActive("CAMPAIGN_PAUSED", "ACTIVE"), false);
  assert.equal(isMetaCampaignActive("ARCHIVED", "ACTIVE"), false);
  assert.equal(isMetaCampaignActive("DELETED", "ACTIVE"), false);
  assert.equal(metaCampaignLifecycle("COMPLETED", "ACTIVE"), "completed");
});

test("aggregates brands and sorts campaign performance by spend", () => {
  const campaigns = campaignPerformance([metric({ spend: 90, campaignName: "Volvo EX30" }), metric({ id: "2", externalCampaignId: "campaign-2", spend: 180, campaignName: "Mazda CX-5" })], []);
  const brands = brandPerformance(campaigns);
  assert.equal(campaigns[0].spend, 180);
  assert.equal(brands[0].brand, "Mazda");
  assert.equal(brands[0].spendShare, 2 / 3);
});

test("returns only campaigns meeting meaningful attention rules and handles an empty watchlist", () => {
  const watched = campaignPerformance([metric({ spend: 150, impressions: 6_000, linkClicks: 20, campaignName: "Volvo awareness" })], [metric({ id: "previous", spend: 100, impressions: 5_000, linkClicks: 100, campaignName: "Volvo awareness" })]);
  const attention = campaignNeedsAttention(watched, 1.5);
  assert.deepEqual(attention[0].reasons, ["Low CTR", "High CPC", "CTR below account average", "Link clicks declined versus the previous period"]);
  assert.deepEqual(campaignNeedsAttention(campaignPerformance([metric({ spend: 20, impressions: 500, linkClicks: 20 })], []), 2), []);
});

test("formats trend values and tooltip content safely for every metric", () => {
  assert.equal(formatMetaTrendValue("spend", 68.42), "€68.42");
  assert.equal(formatMetaTrendValue("impressions", 24_310), "24,310");
  assert.equal(formatMetaTrendValue("linkClicks", 8421), "8,421");
  assert.equal(formatMetaTrendValue("ctr", 4.84), "4.8%");
  assert.equal(formatMetaTrendValue("spend", Number.NaN), "—");
  assert.equal(formatMetaTrendValue("ctr", null), "—");
  assert.match(formatMetaTrendDate("2026-07-21"), /21 Jul 2026/);
  assert.equal(formatMetaTrendDate("not-a-date"), "—");
});

test("uses one daily source for metric switching, table rows, and sparse or single-day data", () => {
  const rows = [metric({ spend: 10, impressions: 1_000, linkClicks: 20, metricDate: "2026-07-20" }), metric({ id: "2", externalCampaignId: "campaign-2", spend: 5, impressions: 500, linkClicks: 10, metricDate: "2026-07-20" }), metric({ id: "3", externalCampaignId: "campaign-3", spend: 25, impressions: 2_000, linkClicks: 50, metricDate: "2026-07-22" })];
  const daily = metaDailyBreakdown(rows);
  assert.deepEqual(daily.map((row) => row.date), ["2026-07-20", "2026-07-22"]);
  assert.deepEqual(daily[0], { date: "2026-07-20", spend: 15, impressions: 1_500, linkClicks: 30, ctr: 2 });
  assert.deepEqual(metaDailyTrend(rows, "spend").map((row) => row.value), [15, 25]);
  assert.deepEqual(metaDailyTrend(rows, "impressions").map((row) => row.value), [1_500, 2_000]);
  assert.deepEqual(metaDailyTrend(rows, "linkClicks").map((row) => row.value), [30, 50]);
  assert.deepEqual(metaDailyTrend(rows, "ctr").map((row) => row.value), [2, 2.5]);
  assert.equal(metaDailyTrend([rows[0]], "spend").length, 1);
  assert.deepEqual(metaDailyTrend([], "spend"), []);
  assert.deepEqual(metaTrendAxisTicks([]), [0]);
  assert.equal(metaTrendAxisTicks([0, 15, 25]).at(-1), 0);
});
