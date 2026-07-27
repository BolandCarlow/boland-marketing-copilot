import assert from "node:assert/strict";
import test from "node:test";
import {
  averageDailyMetaSpend,
  calendarDaysInMetaRange,
  calculateMetaTotals,
  classifyMetaCampaign,
  deduplicateMetaMetrics,
  filterMetaMetricsForAdAccount,
  filterMetaMetrics,
  percentageChange,
  previousEquivalentRange,
  type MetaMetric
} from "./analytics.ts";
import { isMetaCampaignActive, metaCampaignLifecycle } from "./campaign-status.ts";

const metric = (changes: Partial<MetaMetric> = {}): MetaMetric => ({
  id: "1", externalCampaignId: "campaign-1", campaignName: "Škoda Enyaq", campaignStatus: "active", metricDate: "2026-07-20",
  impressions: 1_000, reach: 800, clicks: 50, spend: 100, leads: 4, linkClicks: 40, ctr: 5, cpc: 2, cpm: 100, updatedAt: "2026-07-21T10:00:00Z", ...changes
});

test("classifies campaigns case-insensitively and keeps used Škoda as Used Cars", () => {
  assert.equal(classifyMetaCampaign("USED ŠKODA OCTAVIA"), "Used Cars");
  assert.equal(classifyMetaCampaign("Volvo EX30 Launch"), "Volvo");
  assert.equal(classifyMetaCampaign("Peugeot AfterSales Service"), "Aftersales");
});

test("aggregates KPIs with safe cost calculations", () => {
  const totals = calculateMetaTotals([metric(), metric({ id: "2", externalCampaignId: "campaign-2", spend: 50, clicks: 0, leads: 0, impressions: 0 })]);
  assert.equal(totals.spend, 150); assert.equal(totals.leads, 4); assert.equal(totals.costPerLead, 37.5);
  assert.equal(calculateMetaTotals([metric({ spend: 0, clicks: 0, impressions: 0, leads: 0 })]).costPerLead, null);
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
