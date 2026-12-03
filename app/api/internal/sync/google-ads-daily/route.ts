import { NextResponse } from "next/server";
import { hasValidScheduledSyncSecret } from "@/lib/data-platform/security";
import { refreshScheduledGoogleAdsReports } from "@/lib/integrations/google-analytics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!hasValidScheduledSyncSecret(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const result = await refreshScheduledGoogleAdsReports();
    return NextResponse.json({ provider: "google-ads", ...result }, { status: result.failed ? 500 : 200 });
  } catch {
    return NextResponse.json({ error: "Google Ads daily refresh could not start." }, { status: 500 });
  }
}
