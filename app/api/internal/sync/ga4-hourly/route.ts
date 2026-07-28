import { NextResponse } from "next/server";
import { hasValidScheduledSyncSecret } from "@/lib/data-platform/security";
import { invokeHourlyEdgeSync } from "@/lib/integrations/hourly-edge-sync";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!hasValidScheduledSyncSecret(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return NextResponse.json({ provider: "ga4", ...(await invokeHourlyEdgeSync("ga4")) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "GA4 hourly sync failed." }, { status: 500 });
  }
}
