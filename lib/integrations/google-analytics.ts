import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export type Ga4Connection = {
  id: string;
  user_id: string;
  property_id: string;
  refresh_token_ciphertext: string;
  needs_reauth: boolean;
  last_refreshed_at: string | null;
  last_error: string | null;
};

type GoogleTokenResponse = { access_token?: string; error?: string; error_description?: string };

export const ga4PropertyId = () => process.env.GA4_PROPERTY_ID || "259586098";

function tokenEncryptionKey() {
  const value = process.env.GA_TOKEN_ENCRYPTION_KEY;
  if (!value) throw new Error("GA token encryption is not configured.");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error("GA token encryption key must be 32 bytes in base64.");
  return key;
}

/**
 * Format: version byte + 12-byte IV + GCM tag + ciphertext, all base64 encoded.
 * This is intentionally compatible with the deployed ga4-scheduled-refresh
 * Edge Function, which rearranges the tag for Web Crypto before decrypting.
 */
export function encryptGa4RefreshToken(refreshToken: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

function decryptGa4RefreshToken(envelope: string) {
  const raw = Buffer.from(envelope, "base64");
  if (raw.length < 30 || raw[0] !== 1) throw new Error("The stored Google Analytics token is invalid. Reconnect Google Analytics.");
  const decipher = createDecipheriv("aes-256-gcm", tokenEncryptionKey(), raw.subarray(1, 13));
  decipher.setAuthTag(raw.subarray(13, 29));
  return Buffer.concat([decipher.update(raw.subarray(29)), decipher.final()]).toString("utf8");
}

export async function getGa4Connection(userId: string) {
  const { data, error } = await createAdminClient().from("ga4_connections")
    .select("id,user_id,property_id,refresh_token_ciphertext,needs_reauth,last_refreshed_at,last_error")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Google Analytics connection status could not be read.");
  return data as Ga4Connection | null;
}

async function refreshAccessToken(connection: Ga4Connection, options?: { signal?: AbortSignal; recordReauth?: boolean }) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || "",
      refresh_token: decryptGa4RefreshToken(connection.refresh_token_ciphertext),
      grant_type: "refresh_token"
    }),
    cache: "no-store",
    signal: options?.signal
  });
  const payload = await response.json().catch(() => ({})) as GoogleTokenResponse;
  if (!response.ok || !payload.access_token) {
    if (options?.recordReauth !== false) {
      await createAdminClient().from("ga4_connections").update({ needs_reauth: true, last_error: "Google rejected the refresh token. Reconnect Google Analytics." }).eq("id", connection.id);
    }
    throw new Error(payload.error_description || "Google rejected the refresh token. Reconnect Google Analytics.");
  }
  return payload.access_token;
}

export type LinkedGoogleAdsCampaign = {
  id: string;
  name: string;
  spend: number;
  clicks: number;
  keyEvents: number;
};

function googleAdsCustomerId(accountIdentifier: string) {
  const id = accountIdentifier.replaceAll("-", "").trim();
  return /^\d{10}$/.test(id) ? id : null;
}

export async function getSavedGoogleAdsReport(connection: Ga4Connection, accountIdentifier: string) {
  const customerId = googleAdsCustomerId(accountIdentifier);
  if (!customerId) return null;
  const { data, error } = await createAdminClient().from("google_ads_daily_reports")
    .select("campaigns,refreshed_at")
    .eq("user_id", connection.user_id)
    .eq("property_id", connection.property_id)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error("The saved Google Ads report could not be loaded.");
  return data as { campaigns: LinkedGoogleAdsCampaign[]; refreshed_at: string } | null;
}

export async function refreshScheduledGoogleAdsReports() {
  const admin = createAdminClient();
  const { data: settings, error } = await admin.from("integration_settings")
    .select("user_id,account_identifier")
    .eq("provider", "google-ads")
    .not("account_identifier", "is", null);
  if (error) throw new Error("Could not read the Google Ads integration settings.");

  const outcomes = await Promise.all(settings.map(async (setting) => {
    try {
      const customerId = googleAdsCustomerId(setting.account_identifier);
      const connection = customerId ? await getGa4Connection(setting.user_id) : null;
      if (!customerId || !connection || connection.needs_reauth) return { status: "skipped" };
      const refreshedAt = new Date().toISOString();
      const campaigns = await getGa4LinkedGoogleAdsCampaigns(connection, customerId);
      const { error: saveError } = await admin.rpc("save_google_ads_daily_report", {
        report_user: connection.user_id,
        property: connection.property_id,
        customer: customerId,
        report_time: refreshedAt,
        report_campaigns: campaigns
      });
      if (saveError) throw saveError;
      return { status: "success", records: campaigns.length };
    } catch (error) {
      console.error("Google Ads scheduled refresh failed", error instanceof Error ? error.message : "Could not save report.");
      return { status: "failed" };
    }
  }));
  return {
    refreshed: outcomes.filter(({ status }) => status === "success").length,
    skipped: outcomes.filter(({ status }) => status === "skipped").length,
    failed: outcomes.filter(({ status }) => status === "failed").length,
    campaigns: outcomes.reduce((total, outcome) => total + (outcome.records ?? 0), 0)
  };
}

type GoogleAdsReportResponse = {
  rowCount?: number;
  rows?: Array<{
    dimensionValues?: Array<{ value?: string }>;
    metricValues?: Array<{ value?: string }>;
  }>;
};

export async function getGa4LinkedGoogleAdsCampaigns(connection: Ga4Connection, accountIdentifier: string) {
  const accountId = googleAdsCustomerId(accountIdentifier);
  if (!accountId || !/^\d+$/.test(connection.property_id)) {
    throw new Error("The Google Ads customer ID or Analytics property is invalid.");
  }
  const formattedId = accountId.slice(0, 3) + "-" + accountId.slice(3, 6) + "-" + accountId.slice(6);
  const signal = AbortSignal.timeout(8_000);
  const accessToken = await refreshAccessToken(connection, { signal, recordReauth: false });
  const reportLimit = 5000;
  const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${connection.property_id}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      dateRanges: [{ startDate: "30daysAgo", endDate: "yesterday" }],
      dimensions: ["googleAdsCustomerId", "googleAdsCampaignId", "googleAdsCampaignName"].map((name) => ({ name })),
      metrics: ["advertiserAdCost", "advertiserAdClicks", "keyEvents"].map((name) => ({ name })),
      dimensionFilter: {
        andGroup: {
          expressions: [
            { filter: { fieldName: "googleAdsCustomerId", inListFilter: { values: [accountId, formattedId] } } },
            { filter: { fieldName: "googleAdsCampaignName", stringFilter: { matchType: "PARTIAL_REGEXP", value: "\\bcarlow\\b", caseSensitive: false } } },
            { notExpression: { filter: { fieldName: "googleAdsCampaignName", stringFilter: { matchType: "PARTIAL_REGEXP", value: "\\bwexford\\b", caseSensitive: false } } } }
          ]
        }
      },
      orderBys: [{ metric: { metricName: "advertiserAdCost" }, desc: true }],
      currencyCode: "EUR",
      limit: String(reportLimit)
    }),
    signal,
    cache: "no-store"
  });
  if (!response.ok) throw new Error("The linked Google Ads report could not be loaded from Google Analytics.");

  const result = await response.json() as GoogleAdsReportResponse;
  if ((result.rowCount ?? 0) > reportLimit) throw new Error("The Google Ads report exceeded the campaign limit.");
  const campaigns: LinkedGoogleAdsCampaign[] = [];
  for (const row of result.rows ?? []) {
    const [customer, campaign, label] = row.dimensionValues ?? [];
    const name = label?.value;
    const id = campaign?.value;
    if (!name || !id || customer?.value?.replaceAll("-", "") !== accountId || !/\bcarlow\b/i.test(name) || /\bwexford\b/i.test(name)) continue;
    const [spend, clicks, keyEvents] = (row.metricValues ?? []).map(({ value }) => Number(value));
    if (![spend, clicks, keyEvents].every(Number.isFinite)) continue;
    campaigns.push({ id, name, spend, clicks, keyEvents });
  }
  return campaigns;
}

export async function testGa4Connection(userId: string) {
  const connection = await getGa4Connection(userId);
  if (!connection) throw new Error("Connect Google Analytics before testing the connection.");
  if (connection.needs_reauth) throw new Error("Google Analytics needs to be reconnected before it can be tested.");
  const accessToken = await refreshAccessToken(connection);
  const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${connection.property_id}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }], metrics: [{ name: "sessions" }], limit: "1" }),
    cache: "no-store"
  });
  if (!response.ok) {
    const detail = await response.text();
    const message = `GA4 API request failed: ${detail.slice(0, 280)}`;
    await createAdminClient().from("ga4_connections").update({ last_error: message }).eq("id", connection.id);
    throw new Error(message);
  }
  await createAdminClient().from("ga4_connections").update({ needs_reauth: false, last_error: null }).eq("id", connection.id);
  return `Connected to GA4 property ${connection.property_id}.`;
}

export async function triggerGa4Sync(userId: string) {
  const connection = await getGa4Connection(userId);
  if (!connection) throw new Error("Connect Google Analytics before syncing.");
  if (connection.needs_reauth) throw new Error("Google Analytics needs to be reconnected before syncing.");
  const secret = process.env.GA4_CRON_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !url) throw new Error("GA4 sync is not configured on the server.");
  const response = await fetch(`${url}/functions/v1/ga4-scheduled-refresh`, {
    method: "POST", headers: { Authorization: `Bearer ${secret}`, "X-Boland-Sync-Trigger": "manual" }, cache: "no-store"
  });
  const payload = await response.json().catch(() => ({})) as { refreshed?: number; failed?: number; error?: string };
  if (!response.ok) throw new Error(payload.error || "The GA4 refresh function could not be started.");
  if (payload.failed) throw new Error(`GA4 refresh completed with ${payload.failed} failed connection${payload.failed === 1 ? "" : "s"}.`);
  return `GA4 sync completed. ${payload.refreshed ?? 0} connection${payload.refreshed === 1 ? "" : "s"} refreshed.`;
}

export async function disconnectGa4(userId: string) {
  const { error } = await createAdminClient().from("ga4_connections").delete().eq("user_id", userId);
  if (error) throw new Error("Google Analytics could not be disconnected.");
}
