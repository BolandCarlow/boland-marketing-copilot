export type ExecutivePeriod = { start: string; endExclusive: string; previousStart: string; previousEndExclusive: string };

export type ExecutiveLead = { source: string | null; brand: string | null };
export type ExecutiveGa4Day = { date: string; sessions: number | null; engagedSessions: number | null };

const finite = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

export function currentMonthExecutivePeriod(now: Date) : ExecutivePeriod {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const endExclusive = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const previousStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return { start: start.toISOString().slice(0, 10), endExclusive: endExclusive.toISOString().slice(0, 10), previousStart: previousStart.toISOString().slice(0, 10), previousEndExclusive: start.toISOString().slice(0, 10) };
}

export function sumExecutiveValues<T>(rows: readonly T[], read: (row: T) => unknown) { return rows.reduce((total, row) => total + finite(read(row)), 0); }
export function executiveRate(numerator: number | null, denominator: number | null) { return numerator !== null && denominator !== null && denominator > 0 ? numerator / denominator : null; }
export function executiveChange(current: number | null, previous: number | null) { return current !== null && previous !== null && previous > 0 ? (current - previous) / previous : null; }

export function topExecutiveLabel(rows: readonly ExecutiveLead[], key: "source" | "brand") {
  const counts = new Map<string, number>();
  for (const row of rows) { const value = row[key]?.trim(); if (value) counts.set(value, (counts.get(value) ?? 0) + 1); }
  return [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "en"))[0]?.[0] ?? null;
}

export function executiveGa4Period(rows: readonly ExecutiveGa4Day[], start: string, endExclusive: string) {
  const scoped = rows.filter((row) => row.date >= start && row.date < endExclusive);
  if (!scoped.length) return { sessions: null, engagedSessions: null, engagementRate: null };
  const sessions = sumExecutiveValues(scoped, (row) => row.sessions); const engagedSessions = sumExecutiveValues(scoped, (row) => row.engagedSessions);
  return { sessions, engagedSessions, engagementRate: executiveRate(engagedSessions, sessions) };
}

export function executiveSummary(input: { leadChange: number | null; sessionChange: number | null; spend: number | null; topLeadSource: string | null; topBrand: string | null; metaConnected: boolean; ga4Connected: boolean }) {
  const statements: string[] = [];
  if (input.sessionChange !== null) statements.push(`Website sessions ${input.sessionChange >= 0 ? "increased" : "decreased"} compared with the previous available period.`);
  if (input.leadChange !== null) statements.push(`Lead volume ${input.leadChange >= 0 ? "increased" : "decreased"} compared with the previous period.`);
  if (input.topLeadSource) statements.push(`${input.topLeadSource} generated the highest number of leads.`);
  else if (input.topBrand) statements.push(`${input.topBrand} generated the highest number of leads.`);
  if (input.spend !== null && input.spend > 0) statements.push("Paid-media investment is available from connected channels.");
  if (!input.metaConnected || !input.ga4Connected) statements.push("Connect the remaining data sources to complete the executive view.");
  return statements.slice(0, 4);
}
