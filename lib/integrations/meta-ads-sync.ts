import "server-only";

import { syncMetaCampaignStatuses, syncProviderRecords } from "@/lib/data-platform/sync-service";
import { decryptMetaCredential } from "@/lib/meta/crypto";
import { getMetaCampaigns, getMetaInsights } from "@/lib/meta/graph";
import { isMetaCampaignActive } from "@/lib/meta/campaign-status";
import { metaSyncErrorMessage } from "@/lib/meta/sync-error";
import { createAdminClient } from "@/lib/supabase/admin";

type MetaSyncConnection = {
  id: string;
  userId: string;
  encryptedAccessToken: string;
  adAccountId: string;
};

type SyncTrigger = "manual" | "scheduled";

async function recordHistory(input: {
  userId: string;
  syncJobId: string;
  adAccountId: string;
  triggerType: SyncTrigger;
  status: "success" | "failed";
  recordsReceived: number;
  recordsProcessed: number;
  error?: string;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin.from("integration_sync_history").insert({
    user_id: input.userId,
    integration_setting_id: null,
    sync_job_id: input.syncJobId,
    provider: "meta-ads",
    trigger_type: input.triggerType,
    status: input.status,
    records_received: input.recordsReceived,
    records_processed: input.recordsProcessed,
    completed_at: new Date().toISOString(),
    error_message: input.error ?? null,
    details: { source: "meta-ads", accountId: input.adAccountId }
  }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export async function syncMetaAdsConnection(connection: MetaSyncConnection, triggerType: SyncTrigger = "manual") {
  const admin = createAdminClient();
  const queuedAt = new Date().toISOString();
  const { data: job, error: jobError } = await admin.from("marketing_sync_jobs").insert({
    provider: "meta-ads",
    connection_lock_key: `meta-ads:${connection.id}`,
    payload: { connectionId: connection.id, adAccountId: connection.adAccountId, triggerType }
  }).select("id").single();
  if (jobError || !job) {
    if (jobError?.code === "23505") throw new Error("A Meta Ads sync is already in progress for this account.");
    throw jobError ?? new Error("Meta Ads sync job could not be created.");
  }

  const { error: startError } = await admin.from("marketing_sync_jobs").update({
    status: "processing",
    attempts: 1,
    started_at: queuedAt,
    error_message: null
  }).eq("id", job.id);
  if (startError) {
    await admin.from("marketing_sync_jobs").update({ status: "failed", completed_at: new Date().toISOString(), error_message: startError.message }).eq("id", job.id);
    throw startError;
  }

  let recordsReceived = 0;
  try {
    const accessToken = decryptMetaCredential(connection.encryptedAccessToken);
    const campaigns = await getMetaCampaigns(accessToken, connection.adAccountId);
    await syncMetaCampaignStatuses(campaigns.map((campaign) => ({
      externalCampaignId: campaign.id,
      campaignName: campaign.name,
      effectiveStatus: campaign.effectiveStatus,
      status: campaign.status
    })));
    const activeCampaignIds = new Set(campaigns.filter((campaign) => isMetaCampaignActive(campaign.effectiveStatus, campaign.status)).map((campaign) => campaign.id));
    const records = (await getMetaInsights(accessToken, connection.adAccountId, activeCampaignIds))
      .map((record) => ({ ...record, adAccountId: connection.adAccountId }));
    recordsReceived = records.length;
    const recordsProcessed = await syncProviderRecords("meta-ads", records);
    const completedAt = new Date().toISOString();

    const { error: snapshotError } = await admin.from("meta_snapshots").upsert({
      connection_id: connection.id,
      user_id: connection.userId,
      snapshot_date: completedAt.slice(0, 10),
      status: "succeeded",
      payload: { source: triggerType, accountId: connection.adAccountId, recordsReceived, recordsProcessed },
      error_message: null
    }, { onConflict: "connection_id,snapshot_date" });
    if (snapshotError) throw snapshotError;

    const { error: completeError } = await admin.from("marketing_sync_jobs").update({
      status: "completed",
      completed_at: completedAt,
      error_message: null
    }).eq("id", job.id);
    if (completeError) throw completeError;

    await recordHistory({ userId: connection.userId, syncJobId: job.id, adAccountId: connection.adAccountId, triggerType, status: "success", recordsReceived, recordsProcessed });
    const { error: connectionError } = await admin.from("meta_connections").update({
      last_sync_at: completedAt,
      last_sync_status: "succeeded",
      last_refresh_error: null
    }).eq("id", connection.id);
    if (connectionError) throw connectionError;

    return { recordsReceived, recordsProcessed };
  } catch (error) {
    const message = metaSyncErrorMessage(error);
    const completedAt = new Date().toISOString();
    console.error("[meta-ads-sync] sync failed", {
      connectionId: connection.id,
      adAccountId: connection.adAccountId,
      jobId: job.id,
      message
    });
    await Promise.all([
      admin.from("marketing_sync_jobs").update({ status: "failed", completed_at: completedAt, error_message: message }).eq("id", job.id),
      admin.from("meta_snapshots").upsert({
        connection_id: connection.id,
        user_id: connection.userId,
        snapshot_date: completedAt.slice(0, 10),
        status: "failed",
        payload: { source: triggerType, accountId: connection.adAccountId, recordsReceived },
        error_message: message
      }, { onConflict: "connection_id,snapshot_date" }),
      admin.from("meta_connections").update({
        last_sync_at: completedAt,
        last_sync_status: "failed",
        last_refresh_error: message
      }).eq("id", connection.id)
    ]);

    try {
      const syncHistoryId = await recordHistory({
        userId: connection.userId,
        syncJobId: job.id,
        adAccountId: connection.adAccountId,
        triggerType,
        status: "failed",
        recordsReceived,
        recordsProcessed: 0,
        error: message
      });
      await admin.from("integration_error_logs").insert({
        user_id: connection.userId,
        integration_setting_id: null,
        sync_history_id: syncHistoryId,
        provider: "meta-ads",
        error_code: "META_SYNC_FAILED",
        message,
        context: { connectionId: connection.id, adAccountId: connection.adAccountId, triggerType }
      });
    } catch {
      // The original sync error is the useful error to return to the user.
    }
    throw new Error(message);
  }
}
