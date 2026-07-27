import assert from "node:assert/strict";
import test from "node:test";
import { currentMonthExecutivePeriod, executiveChange, executiveGa4Period, executiveRate, executiveSummary, sumExecutiveValues, topExecutiveLabel } from "./executive-home.ts";

test("aggregates current-month values and protects conversion from zero division", () => {
  const period = currentMonthExecutivePeriod(new Date("2026-07-27T12:00:00Z"));
  assert.deepEqual(period, { start: "2026-07-01", endExclusive: "2026-08-01", previousStart: "2026-06-01", previousEndExclusive: "2026-07-01" });
  assert.equal(sumExecutiveValues([{ amount: 20 }, { amount: "5" }, { amount: Number.NaN }], (row) => row.amount), 25);
  assert.equal(executiveRate(5, 100), 0.05); assert.equal(executiveRate(5, 0), null); assert.equal(executiveRate(null, 100), null);
});

test("uses only scoped GA4 days and calculates valid comparisons", () => {
  const result = executiveGa4Period([{ date: "2026-07-01", sessions: 100, engagedSessions: 60 }, { date: "2026-07-02", sessions: 50, engagedSessions: 30 }, { date: "2026-06-30", sessions: 999, engagedSessions: 999 }], "2026-07-01", "2026-08-01");
  assert.deepEqual(result, { sessions: 150, engagedSessions: 90, engagementRate: 0.6 });
  assert.equal(executiveChange(120, 100), 0.2); assert.equal(executiveChange(120, 0), null);
});

test("creates deterministic summaries and safe missing-data fallbacks", () => {
  assert.equal(topExecutiveLabel([{ source: "Organic", brand: null }, { source: "Organic", brand: "Volvo" }, { source: "Paid", brand: "Volvo" }], "source"), "Organic");
  const summary = executiveSummary({ leadChange: 0.1, sessionChange: -0.05, spend: 100, topLeadSource: "Organic", topBrand: null, metaConnected: true, ga4Connected: true });
  assert.equal(summary.length, 4); assert.match(summary[0], /decreased/); assert.match(summary[2], /Organic/);
  assert.deepEqual(executiveSummary({ leadChange: null, sessionChange: null, spend: null, topLeadSource: null, topBrand: null, metaConnected: true, ga4Connected: true }), []);
});
