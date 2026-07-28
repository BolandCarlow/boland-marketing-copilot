// Deploy with: supabase functions deploy ga4-scheduled-refresh --no-verify-jwt
// The Vercel hourly scheduler invokes this function with GA4_CRON_SECRET.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const propertyMetrics = ["activeUsers", "sessions", "newUsers", "engagedSessions", "keyEvents"];
const text = new TextDecoder();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const bytes = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
const now = () => new Date().toISOString();

async function decrypt(envelope: string) {
  const raw = bytes(envelope);
  const keyValue = Deno.env.get("GA_TOKEN_ENCRYPTION_KEY");
  if (raw[0] !== 1 || !keyValue) throw new Error("The stored GA4 refresh token cannot be decrypted.");
  const key = await crypto.subtle.importKey("raw", bytes(keyValue), "AES-GCM", false, ["decrypt"]);
  // Node stores GCM's tag before ciphertext; Web Crypto expects it appended.
  const encrypted = new Uint8Array(raw.length - 13);
  encrypted.set(raw.slice(29));
  encrypted.set(raw.slice(13, 29), raw.length - 29);
  return text.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(1, 13), tagLength: 128 }, key, encrypted));
}

const report = (dimensions: string[], metrics: string[], startDate: string, endDate: string, limit = 10, irelandOnly = false) => ({
  dateRanges: [{ startDate, endDate }], dimensions: dimensions.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), limit: String(limit),
  ...(irelandOnly ? { dimensionFilter: { filter: { fieldName: "country", stringFilter: { matchType: "EXACT", value: "Ireland", caseSensitive: false } } } } : {}),
  orderBys: dimensions[0] === "date" ? [{ dimension: { dimensionName: "date" } }] : [{ metric: { metricName: metrics[0] }, desc: true }]
});
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
function completeMonths() {
  const current = new Date();
  const thisMonth = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
  const lastMonthStart = new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() - 1, 1));
  const previousMonthStart = new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() - 2, 1));
  return { lastMonth: [isoDate(lastMonthStart), isoDate(new Date(thisMonth.getTime() - 86_400_000))], previousMonth: [isoDate(previousMonthStart), isoDate(new Date(lastMonthStart.getTime() - 86_400_000))] } as const;
}

async function recordHistory(db: ReturnType<typeof createClient>, input: Record<string, unknown>) {
  const { data, error } = await db.from("integration_sync_history").insert(input).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function expireStaleJob(db: ReturnType<typeof createClient>, lockKey: string) {
  const cutoff = new Date(Date.now() - 55 * 60 * 1000).toISOString();
  await db.from("marketing_sync_jobs").update({ status: "failed", completed_at: now(), error_message: "Hourly sync exceeded its overlap window." }).eq("connection_lock_key", lockKey).eq("status", "processing").lt("started_at", cutoff);
  await db.from("marketing_sync_jobs").update({ status: "failed", completed_at: now(), error_message: "Hourly sync was not started before its overlap window." }).eq("connection_lock_key", lockKey).eq("status", "pending").lt("queued_at", cutoff);
}

async function createJob(db: ReturnType<typeof createClient>, connection: { id: string; user_id: string; property_id: string }, triggerType: string) {
  const lockKey = `ga4:${connection.id}`;
  await expireStaleJob(db, lockKey);
  const { data, error } = await db.from("marketing_sync_jobs").insert({
    provider: "ga4", status: "processing", attempts: 1, started_at: now(), connection_lock_key: lockKey,
    payload: { connectionId: connection.id, propertyId: connection.property_id, triggerType }
  }).select("id").maybeSingle();
  if (error?.code === "23505") return null;
  if (error || !data) throw error ?? new Error("GA4 sync job could not be created.");
  return data.id as string;
}

async function refreshConnection(db: ReturnType<typeof createClient>, connection: { id: string; user_id: string; property_id: string; refresh_token_ciphertext: string }, triggerType: string) {
  const startedAt = now();
  const jobId = await createJob(db, connection, triggerType);
  if (!jobId) {
    await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: null, provider: "ga4", trigger_type: triggerType, status: "skipped", started_at: startedAt, completed_at: now(), details: { connectionId: connection.id, propertyId: connection.property_id, reason: "A GA4 sync is already running for this property." } });
    return { status: "skipped" as const, reports: 0 };
  }

  let reportsReceived = 0;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: Deno.env.get("GOOGLE_OAUTH_CLIENT_ID") ?? "", client_secret: Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET") ?? "", refresh_token: await decrypt(connection.refresh_token_ciphertext), grant_type: "refresh_token" }) });
    if (!tokenResponse.ok) {
      const message = `Google token refresh failed: ${await tokenResponse.text() || tokenResponse.statusText}`;
      await db.from("ga4_connections").update({ needs_reauth: true, last_error: message }).eq("id", connection.id);
      throw new Error(message);
    }
    const { access_token } = await tokenResponse.json();
    if (!access_token) throw new Error("Google did not return a GA4 access token.");
    const months = completeMonths();
    const pageInterestMetrics = ["screenPageViews", "activeUsers", "sessions", "engagedSessions", "keyEvents"];
    const requests = [report([], propertyMetrics, "30daysAgo", "yesterday", 1), report(["sessionDefaultChannelGroup"], propertyMetrics, "30daysAgo", "yesterday"), report(["deviceCategory"], propertyMetrics, "30daysAgo", "yesterday"), report(["landingPagePlusQueryString", "pageTitle"], propertyMetrics, "30daysAgo", "yesterday", 20), report(["date"], propertyMetrics, "30daysAgo", "yesterday", 31), report([], propertyMetrics, ...months.lastMonth, 1), report([], propertyMetrics, ...months.previousMonth, 1), report(["country"], propertyMetrics, "30daysAgo", "yesterday", 250), report(["country", "region"], propertyMetrics, "30daysAgo", "yesterday", 500), report(["country", "city"], propertyMetrics, "30daysAgo", "yesterday", 500), report(["region", "city", "pagePath", "pageTitle"], pageInterestMetrics, "30daysAgo", "yesterday", 5000, true), report(["region", "city", "pagePath", "pageTitle"], pageInterestMetrics, "60daysAgo", "31daysAgo", 5000, true)];
    const runBatch = async (batch: typeof requests) => {
      const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${connection.property_id}:batchRunReports`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ requests: batch }) });
      if (!response.ok) throw new Error(`GA4 report failed: ${await response.text()}`);
      return (await response.json()).reports ?? [];
    };
    const reports = [...await runBatch(requests.slice(0, 5)), ...await runBatch(requests.slice(5, 10)), ...await runBatch(requests.slice(10))];
    reportsReceived = reports.length;
    const completedAt = now();
    const { error: snapshotError } = await db.from("ga4_snapshots").insert({ user_id: connection.user_id, connection_id: connection.id, property_id: connection.property_id, payload: { generatedAt: completedAt, reports } });
    if (snapshotError) throw snapshotError;
    const { error: connectionError } = await db.from("ga4_connections").update({ last_refreshed_at: completedAt, last_error: null }).eq("id", connection.id);
    if (connectionError) throw connectionError;
    await db.from("marketing_sync_jobs").update({ status: "completed", completed_at: completedAt, error_message: null }).eq("id", jobId);
    await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: jobId, provider: "ga4", trigger_type: triggerType, status: "success", records_received: reportsReceived, records_processed: reportsReceived, started_at: startedAt, completed_at: completedAt, details: { connectionId: connection.id, propertyId: connection.property_id, snapshotCreated: true } });
    return { status: "success" as const, reports: reportsReceived };
  } catch (error) {
    const message = errorMessage(error).slice(0, 1000);
    const completedAt = now();
    console.error("GA4 refresh failed", { connectionId: connection.id, message });
    await Promise.all([
      db.from("marketing_sync_jobs").update({ status: "failed", completed_at: completedAt, error_message: message }).eq("id", jobId),
      db.from("ga4_connections").update({ last_error: message }).eq("id", connection.id)
    ]);
    const historyId = await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: jobId, provider: "ga4", trigger_type: triggerType, status: "failed", records_received: reportsReceived, records_processed: 0, started_at: startedAt, completed_at: completedAt, error_message: message, details: { connectionId: connection.id, propertyId: connection.property_id } });
    await db.from("integration_error_logs").insert({ user_id: connection.user_id, integration_setting_id: null, sync_history_id: historyId, provider: "ga4", error_code: "GA4_SCHEDULED_SYNC_FAILED", message, context: { connectionId: connection.id, propertyId: connection.property_id, triggerType } });
    return { status: "failed" as const, reports: 0 };
  }
}

Deno.serve(async (request) => {
  const secret = Deno.env.get("GA4_CRON_SECRET");
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const url = Deno.env.get("SUPABASE_URL"); const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) return Response.json({ error: "Supabase Edge Function credentials are unavailable." }, { status: 500 });
  const db = createClient(url, serviceRole, { auth: { persistSession: false } });
  const triggerType = request.headers.get("x-boland-sync-trigger") === "manual" ? "manual" : "scheduled";
  const { data: connections, error } = await db.from("ga4_connections").select("id,user_id,property_id,refresh_token_ciphertext").eq("needs_reauth", false);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const settled = await Promise.allSettled((connections ?? []).map((connection) => refreshConnection(db, connection, triggerType)));
  const results = settled.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  return Response.json({ refreshed: results.filter((result) => result.status === "success").length, failed: results.filter((result) => result.status === "failed").length + settled.filter((result) => result.status === "rejected").length, skipped: results.filter((result) => result.status === "skipped").length });
});
