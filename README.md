# Boland Marketing Copilot

The Lead Intelligence foundation gives Boland a single Supabase data model for dealership enquiries, lead sources, campaigns, brands, vehicle models, marketing spend, daily KPIs and future AI insights.

This version is deliberately offline: it stores integration configuration and accepts normalized input batches, but it does not call Google, Meta or marketplace APIs.

## Included

- Supabase authentication and a protected, responsive dashboard.
- Unified schema for brands, vehicle models, sources, campaigns, leads, website metrics, Google Ads metrics, Meta Ads metrics, daily KPI summaries and insights.
- A platform-neutral marketing spend table for blended spend and cost-per-lead reporting.
- Responsive lead dashboard with source, brand, model and platform breakdowns plus 7-day and 30-day trends.
- Settings → Integrations centre for Google Analytics 4, Google Ads, Meta Ads, Carzone, DoneDeal, CarsIreland, Website Forms and Gmail Lead Inbox.
- Reusable provider adapter contract with encrypted OAuth/API-key configuration, offline connection tests, manual sync controls and automatic schedule metadata.
- User-scoped sync history and structured error logs that never store credentials.
- Row-level security for signed-in dashboard users and per-user integration settings.
- AES-256-GCM encryption for provider credentials before they are written to Supabase.
- Provider-neutral sync queue with validation, normalization, idempotent upserts and KPI refreshes.
- Intake contracts for GA4, Google Ads, Meta Ads, Carzone, DoneDeal, CarsIreland and website enquiries.
- Thirty days of fictional seed metrics, campaigns, leads and insights.

## Local setup

1. Copy `.env.example` to `.env.local` and add the Supabase project URL, anon key and service-role key.
2. Generate the integration encryption key and sync API secret using the commands shown in `.env.example`.
3. Apply the migrations in `supabase/migrations` in filename order with the Supabase CLI or SQL editor. The second migration adds lead-intelligence spend facts and a month of sample dealership enquiries.
4. In Supabase Authentication, add `https://boland-marketing-copilot.vercel.app/auth/callback` as a redirect URL and enable Email or Google sign-in. This is the single callback for both Google OAuth and email magic links.
5. Run `npm install` and `npm run dev`.

Never expose `SUPABASE_SERVICE_ROLE_KEY`, `INTEGRATION_CREDENTIALS_ENCRYPTION_KEY` or `MARKETING_SYNC_API_SECRET` to the browser. Only variables prefixed with `NEXT_PUBLIC_` are browser-safe.

## Sync API foundation

Queue a batch with `POST /api/v1/sync/{provider}`. Send the shared secret in `x-boland-sync-secret` and a JSON body containing a `records` array. Supported provider paths are:

- `ga4`
- `google-ads`
- `meta-ads`
- `carzone`
- `donedeal`
- `carsireland`
- `website-enquiries`

The endpoint returns `202 Accepted` and a job ID. It never calls the upstream provider. A future scheduled worker can invoke `POST /api/internal/sync/process` with the same secret to claim and process queued jobs safely.

Automatic integration schedules use `POST /api/internal/integrations/scheduled`, protected by the same `x-boland-sync-secret` header. The endpoint advances due schedules through the registered provider adapter. All adapters in this foundation are placeholders, so scheduled and manual runs are recorded as `skipped` without making an outbound request.

## Daily GA4 and Meta Ads sync

Vercel Cron is the single scheduler for live sources. It calls authenticated internal routes, which then call the corresponding Supabase Edge Function with a provider-specific secret. This keeps scheduler credentials out of the browser and avoids a second Supabase Cron or pg_cron schedule.

- GA4: `0 2 * * *` → `/api/internal/sync/ga4-hourly` → `ga4-scheduled-refresh`
- Meta Ads: `5 2 * * *` → `/api/internal/sync/meta-hourly` → `meta-scheduled-sync`

Meta runs five minutes after GA4 to reduce simultaneous upstream and database load. Connected GA4 properties with valid refresh tokens are eligible automatically. Connected Meta accounts run only when **Automatic sync** is enabled, and only the selected ad account is queried. Both jobs use connection-scoped locks in `marketing_sync_jobs`; the existing 55-minute overlap safeguard marks a stalled run as failed before a safe retry is allowed.

Required Vercel environment variables are `CRON_SECRET`, `GA4_CRON_SECRET`, `META_SCHEDULER_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` (alongside the existing application variables). Set the matching provider credentials and secrets in Supabase before deploying the Edge Functions:

- `GA4_CRON_SECRET`, `GA_TOKEN_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`
- `META_SCHEDULER_SECRET`, `META_CREDENTIALS_ENCRYPTION_KEY`, `META_GRAPH_API_VERSION`

Deploy the required changes with:

```bash
supabase db push
supabase functions deploy ga4-scheduled-refresh --no-verify-jwt
supabase functions deploy meta-scheduled-sync --no-verify-jwt
vercel --prod
```

After the next scheduled run, inspect Vercel Cron logs and query `marketing_sync_jobs` and `integration_sync_history` for `provider in ('ga4', 'meta-ads')`. A successful run has a completed job, a `success` history row with record counts, and an updated provider-specific last-sync field. Failed connections record their original safe error message without preventing other connections from finishing.

## Organic Social Media analytics

Organic Facebook and Instagram reporting is intentionally separate from paid Meta Ads. The Social Media Analytics tab uses `social_connections`, `social_profile_snapshots`, and `social_post_metrics`; it does not read `meta_ads_metrics`, advertising spend, leads, or paid-access tokens. The dashboard is ready to display public post previews and aggregated Page/Instagram Business metrics once a dedicated social connection is approved.

No new Meta permission is requested by the current release. The existing Meta Ads connection is limited to `ads_read,business_management`, which is not sufficient for Page or Instagram organic reporting. A separate Organic Social connection is preferred: it avoids silently expanding the existing ads consent and keeps encrypted connection records and token lifecycles separate.

The planned read-only Facebook Login for Business scope set is:

- `pages_show_list` — discover Facebook Pages a signed-in user manages.
- `pages_read_engagement` — read Page metadata, posts, and supported Page engagement.
- `instagram_basic` — identify the linked Instagram professional account and its media.
- `instagram_manage_insights` — read Instagram account and media insights.

Do not request `read_insights`, `ads_management`, publishing, messaging, comments-management, or content-management permissions for this reporting-only connection. Meta’s current Instagram documentation identifies the Instagram and Page read permissions above for Facebook Login for Business; access for accounts outside app roles requires the appropriate Meta Advanced Access/App Review approval. Confirm the exact permission and feature requirements in the Meta App Dashboard immediately before implementation, as Meta can vary required access by endpoint and Page ownership. See Meta’s [Instagram API permissions guide](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api) and [insights reference](https://www.postman.com/meta/instagram/folder/23987686-f659d7d1-d74c-44e4-9192-9b1e8694c511).

For the future connector, persist only encrypted tokens, aggregated Page/Instagram Business metrics, public post permalinks, and safe public thumbnail URLs. Never store follower identities, private messages, private media, or audience profiles.

### GA4 record

```json
{
  "records": [{
    "date": "2026-07-16",
    "trafficSource": "google / organic",
    "landingPage": "/skoda/octavia",
    "sessions": 320,
    "users": 248,
    "pageViews": 610,
    "engagedSessions": 214,
    "conversions": 18,
    "engagementRate": 0.6688
  }]
}
```

### Google Ads or Meta Ads record

```json
{
  "records": [{
    "date": "2026-07-16",
    "campaignId": "provider-campaign-123",
    "campaignName": "Volvo Electric Range",
    "brand": "Volvo",
    "impressions": 12500,
    "reach": 9100,
    "clicks": 380,
    "spend": 420.5,
    "conversions": 21,
    "conversionValue": 8900,
    "leads": 17
  }]
}
```

Provider-specific fields that do not apply are safely ignored. Google Ads persists conversions and conversion value; Meta Ads persists reach and leads.

### Marketplace or website lead record

```json
{
  "records": [{
    "externalId": "enquiry-123",
    "occurredAt": "2026-07-16T09:30:00Z",
    "brand": "Škoda",
    "vehicle": "Kodiaq",
    "campaignId": "optional-provider-campaign-id",
    "customerName": "Example Customer",
    "email": "customer@example.invalid",
    "phone": "+353 85 000 0000",
    "salesperson": "Sales Team",
    "status": "new",
    "notes": "Requested a test drive."
  }]
}
```

Lead statuses are `new`, `contacted`, `qualified`, `appointment`, `won` and `lost`. Each source/external-ID pair is idempotent, so resending a record updates it rather than creating a duplicate.

## Enabling live connectors later

Live connector workers can be added without changing the database or dashboard contracts. Implement the `IntegrationAdapter` contract in `lib/integrations/adapter-registry.ts`, register the provider adapter on the server, retrieve and decrypt credentials inside that adapter, translate upstream records into the documented batch format, and enqueue them. Decryption and provider SDK calls must remain in server-only code.
## Stock List configuration

Apply the Stock List Supabase migration before deploying. The Copilot uses the existing `CRON_SECRET` to refresh Stock Marketing Insights daily at 06:00 UTC. Team members can also refresh from the Stock List page.

Upload a full stock export as CSV or `.xlsx`. For the Carzone dealer report, the Copilot imports Boland Carlow ads from the latest report date and uses Ad ID as the reference. Days on Site and Market Price are shown as dated advert data. For other stock files, each car needs a Make, Model and a unique Stock Number, Registration or VIN. Include Year, New Used, Trim, Fuel, Transmission, Body Type, Kilometres, Asking Price, Date In Stock, Status and Features for better matches. The page links to a CSV column template.

For automatic competitor comparisons, supply an authorised HTTPS feed in `STOCK_MARKET_FEED_URL` and its optional bearer token in `STOCK_MARKET_FEED_TOKEN`. Use a feed licensed for competitor-listing analysis. The endpoint returns a JSON object with `sources` and `listings`.

- `sources` maps each marketplace name to the ISO 8601 timestamp of its last successful collection. The supported names are `DoneDeal`, `Carzone` and `CarsIreland`. Omit a source if its collection failed. The Copilot accepts listings from sources checked within the last 36 hours.
- Each item in `listings` has `source`, an individual HTTPS advert `url`, `dealer`, `sellerType: "dealer"`, `currency: "EUR"`, numeric `askingPrice`, `make`, `model`, `year`, `condition` (New, Used or Demo), `trim`, `fuel`, `transmission`, `body`, `kilometres` and a string array of `features`. Include `registration` or `vin` when the feed provides it so the Copilot can collapse cross-posts. Used and demo price comparisons require mileage. The feed response limit is 12 MB.

The page shows the sources that supplied current listings and links to the compared ads. A price signal requires at least three eligible listings from two dealers. When the feed is unavailable, the shortlist still uses the uploaded stock and each card links to public marketplace searches.
