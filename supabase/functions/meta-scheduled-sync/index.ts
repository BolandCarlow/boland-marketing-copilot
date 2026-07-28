// Deploy with: supabase functions deploy meta-scheduled-sync --no-verify-jwt
// Invoked hourly by Vercel. Application-level META_SCHEDULER_SECRET remains required.
// @ts-nocheck -- Supabase Edge Functions are checked by the Deno runtime on deploy.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const now = () => new Date().toISOString();
const number = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const bytes = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

async function decrypt(envelope: string) {
  const payload = JSON.parse(envelope) as { version?: number; iv?: string; tag?: string; ciphertext?: string };
  const keyValue = Deno.env.get("META_CREDENTIALS_ENCRYPTION_KEY");
  if (payload.version !== 1 || !payload.iv || !payload.tag || !payload.ciphertext || !keyValue) throw new Error("The stored Meta credential cannot be decrypted.");
  const key = await crypto.subtle.importKey("raw", bytes(keyValue), "AES-GCM", false, ["decrypt"]);
  const ciphertext = bytes(payload.ciphertext); const tag = bytes(payload.tag); const encrypted = new Uint8Array(ciphertext.length + tag.length);
  encrypted.set(ciphertext); encrypted.set(tag, ciphertext.length);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(payload.iv), tagLength: 128 }, key, encrypted));
}

const graphUrl = (path: string) => `https://graph.facebook.com/${Deno.env.get("META_GRAPH_API_VERSION") || "v23.0"}/${path.replace(/^\//, "")}`;
async function graph(path: string, token: string, parameters: Record<string, string>) {
  const url = new URL(graphUrl(path));
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  url.searchParams.set("access_token", token);
  const response = await fetch(url);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.error) throw new Error(`Meta Ads: ${payload.error?.message || `request failed (${response.status})`}`);
  return payload;
}

function campaignStatus(effectiveStatus: string | null, status: string | null) {
  const value = (effectiveStatus || status || "").trim().toUpperCase();
  if (value === "ACTIVE") return "active";
  if (value.includes("DELETED")) return "deleted";
  if (value.includes("ARCHIVED")) return "archived";
  if (value.includes("PAUSED")) return "paused";
  if (["COMPLETED", "ENDED", "INACTIVE"].includes(value)) return "completed";
  return "unknown";
}

async function recordHistory(db, input: Record<string, unknown>) {
  const { data, error } = await db.from("integration_sync_history").insert(input).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function expireStaleJob(db, lockKey: string) {
  const cutoff = new Date(Date.now() - 55 * 60 * 1000).toISOString();
  await db.from("marketing_sync_jobs").update({ status: "failed", completed_at: now(), error_message: "Hourly sync exceeded its overlap window." }).eq("connection_lock_key", lockKey).eq("status", "processing").lt("started_at", cutoff);
  await db.from("marketing_sync_jobs").update({ status: "failed", completed_at: now(), error_message: "Hourly sync was not started before its overlap window." }).eq("connection_lock_key", lockKey).eq("status", "pending").lt("queued_at", cutoff);
}

async function createJob(db, connection) {
  const lockKey = `meta-ads:${connection.id}`;
  await expireStaleJob(db, lockKey);
  const { data, error } = await db.from("marketing_sync_jobs").insert({
    provider: "meta-ads", status: "processing", attempts: 1, started_at: now(), connection_lock_key: lockKey,
    payload: { connectionId: connection.id, adAccountId: connection.ad_account_id, triggerType: "scheduled" }
  }).select("id").maybeSingle();
  if (error?.code === "23505") return null;
  if (error || !data) throw error ?? new Error("Meta Ads sync job could not be created.");
  return data.id as string;
}

async function campaignId(db, sourceId: string, campaign) {
  const effectiveStatus = (campaign.effective_status || campaign.status || "").trim().toUpperCase() || null;
  const changes = { name: campaign.name || campaign.id, channel: "Paid social", status: campaignStatus(campaign.effective_status, campaign.status), meta_effective_status: effectiveStatus, updated_at: now() };
  const { data: updated, error: updateError } = await db.from("campaigns").update(changes).eq("source_id", sourceId).eq("external_id", campaign.id).select("id").maybeSingle();
  if (updateError) throw updateError;
  if (updated) return updated.id as string;
  const { data: inserted, error: insertError } = await db.from("campaigns").insert({ source_id: sourceId, external_id: campaign.id, ...changes }).select("id").single();
  if (insertError) throw insertError;
  return inserted.id as string;
}

function actionCount(actions: Array<{ action_type?: string; value?: string }> | undefined, actionTypes: string[]) {
  return (actions ?? []).filter((action) => actionTypes.includes(action.action_type ?? "")).reduce((total, action) => total + number(action.value), 0);
}

async function persistInsights(db, connection, sourceId: string, campaignsById: Map<string, string>, token: string) {
  const until = new Date(); const since = new Date(until); since.setDate(since.getDate() - 29);
  const response = await graph(`${connection.ad_account_id}/insights`, token, {
    level: "campaign", time_increment: "1", time_range: JSON.stringify({ since: since.toISOString().slice(0, 10), until: until.toISOString().slice(0, 10) }),
    fields: "date_start,campaign_id,campaign_name,impressions,reach,clicks,spend,ctr,cpc,cpm,actions", limit: "500"
  });
  const records = (response.data ?? []).filter((row) => row.date_start && row.campaign_id && campaignsById.has(row.campaign_id));
  const dates = new Set<string>();
  for (const row of records) {
    const campaignId = campaignsById.get(row.campaign_id);
    const metric = {
      source_id: sourceId, campaign_id: campaignId, external_campaign_id: row.campaign_id, ad_account_id: connection.ad_account_id, metric_date: row.date_start,
      impressions: number(row.impressions), reach: number(row.reach), clicks: number(row.clicks), spend: number(row.spend),
      link_clicks: actionCount(row.actions, ["link_click"]), leads: actionCount(row.actions, ["lead", "onsite_conversion.lead_grouped"]),
      ctr: number(row.ctr), cpc: number(row.cpc), cpm: number(row.cpm), raw_payload: row, updated_at: now()
    };
    const { error: metricError } = await db.from("meta_ads_metrics").upsert(metric, { onConflict: "source_id,ad_account_id,external_campaign_id,metric_date" });
    if (metricError) throw metricError;
    const { error: spendError } = await db.from("marketing_spend").upsert({
      source_id: sourceId, campaign_id: campaignId, brand_id: null, external_campaign_id: row.campaign_id, spend_date: row.date_start, platform: "Meta Ads",
      amount: metric.spend, impressions: metric.impressions, clicks: metric.clicks, attributed_leads: Math.round(metric.leads), raw_payload: row, updated_at: now()
    }, { onConflict: "source_id,external_campaign_id,spend_date" });
    if (spendError) throw spendError;
    dates.add(row.date_start);
  }
  for (const targetDate of dates) {
    const { error } = await db.rpc("refresh_daily_kpi_summary", { target_date: targetDate });
    if (error) throw error;
  }
  return records.length;
}

async function syncConnection(db, connection, sourceId: string) {
  const startedAt = now();
  const jobId = await createJob(db, connection);
  if (!jobId) {
    await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: null, provider: "meta-ads", trigger_type: "scheduled", status: "skipped", started_at: startedAt, completed_at: now(), details: { connectionId: connection.id, adAccountId: connection.ad_account_id, reason: "A Meta Ads sync is already running for this account." } });
    return { status: "skipped" as const, records: 0 };
  }
  let recordsReceived = 0;
  try {
    await db.from("meta_connections").update({ last_scheduled_at: startedAt }).eq("id", connection.id);
    const token = await decrypt(connection.encrypted_access_token);
    const campaignResponse = await graph(`${connection.ad_account_id}/campaigns`, token, { fields: "id,name,effective_status,status", limit: "500" });
    const activeCampaigns = (campaignResponse.data ?? []).filter((campaign) => campaign.id && campaignStatus(campaign.effective_status ?? null, campaign.status ?? null) === "active");
    const campaignsById = new Map<string, string>();
    for (const campaign of campaignResponse.data ?? []) {
      if (!campaign.id) continue;
      const id = await campaignId(db, sourceId, campaign);
      if (campaignStatus(campaign.effective_status ?? null, campaign.status ?? null) === "active") campaignsById.set(campaign.id, id);
    }
    recordsReceived = await persistInsights(db, connection, sourceId, campaignsById, token);
    const completedAt = now();
    const { error: snapshotError } = await db.from("meta_snapshots").upsert({ connection_id: connection.id, user_id: connection.user_id, snapshot_date: completedAt.slice(0, 10), status: "succeeded", payload: { source: "meta-scheduled-sync", accountId: connection.ad_account_id, activeCampaigns: activeCampaigns.length, recordsReceived, recordsProcessed: recordsReceived }, error_message: null }, { onConflict: "connection_id,snapshot_date" });
    if (snapshotError) throw snapshotError;
    const { error: jobError } = await db.from("marketing_sync_jobs").update({ status: "completed", completed_at: completedAt, error_message: null }).eq("id", jobId);
    if (jobError) throw jobError;
    const { error: connectionError } = await db.from("meta_connections").update({ last_sync_at: completedAt, last_sync_status: "succeeded", last_refresh_error: null }).eq("id", connection.id);
    if (connectionError) throw connectionError;
    await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: jobId, provider: "meta-ads", trigger_type: "scheduled", status: "success", records_received: recordsReceived, records_processed: recordsReceived, started_at: startedAt, completed_at: completedAt, details: { connectionId: connection.id, adAccountId: connection.ad_account_id, activeCampaigns: activeCampaigns.length } });
    return { status: "success" as const, records: recordsReceived };
  } catch (error) {
    const failure = message(error).slice(0, 1000); const completedAt = now();
    console.error("Meta scheduled sync failed", { connectionId: connection.id, adAccountId: connection.ad_account_id, message: failure });
    await Promise.all([
      db.from("marketing_sync_jobs").update({ status: "failed", completed_at: completedAt, error_message: failure }).eq("id", jobId),
      db.from("meta_snapshots").upsert({ connection_id: connection.id, user_id: connection.user_id, snapshot_date: completedAt.slice(0, 10), status: "failed", payload: { source: "meta-scheduled-sync", accountId: connection.ad_account_id, recordsReceived }, error_message: failure }, { onConflict: "connection_id,snapshot_date" }),
      db.from("meta_connections").update({ last_sync_at: completedAt, last_sync_status: "failed", last_refresh_error: failure }).eq("id", connection.id)
    ]);
    try {
      const historyId = await recordHistory(db, { user_id: connection.user_id, integration_setting_id: null, sync_job_id: jobId, provider: "meta-ads", trigger_type: "scheduled", status: "failed", records_received: recordsReceived, records_processed: 0, started_at: startedAt, completed_at: completedAt, error_message: failure, details: { connectionId: connection.id, adAccountId: connection.ad_account_id } });
      await db.from("integration_error_logs").insert({ user_id: connection.user_id, integration_setting_id: null, sync_history_id: historyId, provider: "meta-ads", error_code: "META_SCHEDULED_SYNC_FAILED", message: failure, context: { connectionId: connection.id, adAccountId: connection.ad_account_id } });
    } catch (historyError) {
      console.error("Meta scheduled sync logging failed", { connectionId: connection.id, message: message(historyError) });
    }
    return { status: "failed" as const, records: 0 };
  }
}

Deno.serve(async (request) => {
  const secret = Deno.env.get("META_SCHEDULER_SECRET");
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Unauthorized." }, 401);
  const url = Deno.env.get("SUPABASE_URL"); const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) return json({ error: "Supabase Edge Function credentials are unavailable." }, 500);
  const db = createClient(url, serviceRole, { auth: { persistSession: false } });
  const { data: source, error: sourceError } = await db.from("marketing_sources").select("id").eq("provider", "meta-ads").single();
  if (sourceError || !source) return json({ error: sourceError?.message || "Meta Ads marketing source is unavailable." }, 500);
  const { data: connections, error } = await db.from("meta_connections").select("id,user_id,encrypted_access_token,ad_account_id").eq("connection_status", "connected").eq("scheduled_sync_enabled", true).not("encrypted_access_token", "is", null).not("ad_account_id", "is", null);
  if (error) return json({ error: error.message }, 500);
  const results = await Promise.allSettled((connections ?? []).map((connection) => syncConnection(db, connection, source.id)));
  const completed = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  return json({ processed: connections?.length ?? 0, synced: completed.filter((result) => result.status === "success").length, failed: completed.filter((result) => result.status === "failed").length + results.filter((result) => result.status === "rejected").length, skipped: completed.filter((result) => result.status === "skipped").length });
});
