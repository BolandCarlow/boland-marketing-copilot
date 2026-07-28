import "server-only";

export type HourlySyncProvider = "ga4" | "meta-ads";

const edgeFunction = (provider: HourlySyncProvider) => provider === "ga4"
  ? { name: "ga4-scheduled-refresh", secret: process.env.GA4_CRON_SECRET }
  : { name: "meta-scheduled-sync", secret: process.env.META_SCHEDULER_SECRET };

export async function invokeHourlyEdgeSync(provider: HourlySyncProvider) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const functionConfig = edgeFunction(provider);
  if (!url || !functionConfig.secret) throw new Error(`${provider} hourly sync is not configured.`);

  const response = await fetch(`${url}/functions/v1/${functionConfig.name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${functionConfig.secret}`, "X-Boland-Sync-Trigger": "scheduled" },
    cache: "no-store"
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof body.error === "string" ? body.error : `${provider} hourly sync failed (${response.status}).`;
    throw new Error(message);
  }
  return body;
}
