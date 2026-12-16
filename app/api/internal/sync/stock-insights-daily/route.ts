import { NextResponse } from "next/server";
import { hasValidScheduledSyncSecret } from "@/lib/data-platform/security";
import { refreshStockInsights } from "@/lib/stock/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  if (!hasValidScheduledSyncSecret(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const result = await refreshStockInsights();
    return NextResponse.json(result, { status: result.status === "market-unavailable" ? 502 : 200 });
  } catch {
    return NextResponse.json({ error: "Stock marketing insights could not be generated." }, { status: 500 });
  }
}
