import assert from "node:assert/strict";
import test from "node:test";
import { analyticsSource } from "../analytics/source.ts";
import { formatGa4Value, ga4AnalyticsAvailability, ga4AxisTicks, ga4EngagementRate, ga4TrendRows, sortedGa4Channels } from "./analytics-hub.ts";
import type { Ga4DashboardData } from "./dashboard.ts";

const data = {
  generatedAt: "2026-07-27T12:00:00Z", propertyId: "123", kpis: [
    { key: "activeUsers", label: "Active users", value: 100, change: 0.2 }, { key: "sessions", label: "Sessions", value: 200, change: 1 },
    { key: "newUsers", label: "New users", value: 50, change: 0.1 }, { key: "engagedSessions", label: "Engaged sessions", value: 120, change: 0.2 },
    { key: "keyEvents", label: "Key events", value: 10, change: 0.25 }, { key: "engagementRate", label: "Engagement rate", value: 0.6, change: 0.1 }
  ],
  channels: [
    { label: "Paid Search", activeUsers: 20, sessions: 80, newUsers: 10, engagedSessions: 50, keyEvents: 4 },
    { label: "Organic Search", activeUsers: 80, sessions: 120, newUsers: 40, engagedSessions: 70, keyEvents: 6 }
  ], devices: [], landingPages: [{ path: "/used-cars", pageTitle: "Used Cars | Boland Carlow", sessions: 90, activeUsers: 40, engagedSessions: 50, keyEvents: 5 }],
  trend: [{ date: "2026-07-20", activeUsers: 40, sessions: 80, newUsers: 20, engagedSessions: 50, keyEvents: 4 }, { date: "2026-07-21", activeUsers: 60, sessions: 120, newUsers: 30, engagedSessions: 70, keyEvents: 6 }]
} satisfies Ga4DashboardData;

test("normalises Analytics source tabs and reports connection and snapshot states", () => {
  assert.equal(analyticsSource(undefined), "meta"); assert.equal(analyticsSource("google-ads"), "google-ads"); assert.equal(analyticsSource("ga4"), "ga4"); assert.equal(analyticsSource("social"), "social"); assert.equal(analyticsSource("invalid"), "meta");
  assert.equal(ga4AnalyticsAvailability(false, null), "connection"); assert.equal(ga4AnalyticsAvailability(true, null), "snapshot"); assert.equal(ga4AnalyticsAvailability(true, data), "ready");
});

test("calculates engagement safely and formats unavailable GA4 values", () => {
  assert.equal(ga4EngagementRate(120, 200), 0.6); assert.equal(ga4EngagementRate(0, 0), null); assert.equal(ga4EngagementRate(null, 20), null);
  assert.equal(formatGa4Value(null), "—"); assert.equal(formatGa4Value(0.456, "percent"), "45.6%"); assert.equal(data.kpis.find((item) => item.key === "sessions")?.change, 1);
});

test("switches daily GA4 trend metrics, sorts channels, and retains landing page titles", () => {
  assert.deepEqual(ga4TrendRows(data, "sessions").map((row) => row.value), [80, 120]);
  assert.deepEqual(ga4TrendRows(data, "newUsers").map((row) => row.value), [20, 30]);
  assert.deepEqual(sortedGa4Channels(data.channels).map((row) => row.label), ["Organic Search", "Paid Search"]);
  assert.equal(data.landingPages[0].pageTitle, "Used Cars | Boland Carlow");
  assert.deepEqual(ga4AxisTicks([]), [0]); assert.equal(ga4AxisTicks([0, 80, 120]).at(-1), 0);
});
