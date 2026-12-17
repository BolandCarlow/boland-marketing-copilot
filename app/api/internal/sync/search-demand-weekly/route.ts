import { NextResponse } from "next/server";
import { hasValidScheduledSyncSecret } from "@/lib/data-platform/security";
import { getWeeklySearchDemand } from "@/lib/search-demand";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  if (!hasValidScheduledSyncSecret(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { period, trends, google, ai } = await getWeeklySearchDemand();
  const unavailable = !trends || google.state === "unavailable" || ai.state === "unavailable";
  return NextResponse.json({
    period, trends: trends ? "current" : "unavailable", searchConsole: google.state, googleAi: ai.state
  }, { status: unavailable ? 502 : 200 });
}
