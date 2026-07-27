"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, Megaphone } from "lucide-react";
import { analyticsSource, type AnalyticsSource } from "@/lib/analytics/source";

export function AnalyticsHub({ initialSource, meta, ga4 }: { initialSource: AnalyticsSource; meta: ReactNode; ga4: ReactNode }) {
  const router = useRouter(); const searchParams = useSearchParams(); const source = analyticsSource(searchParams.get("source") ?? initialSource);
  const setSource = (next: AnalyticsSource) => { const params = new URLSearchParams(searchParams.toString()); params.set("source", next); router.replace(`/dashboard/analytics?${params.toString()}`, { scroll: false }); };
  return <><nav className="analytics-source-tabs" aria-label="Analytics source"><button type="button" className={source === "meta" ? "active" : ""} aria-current={source === "meta" ? "page" : undefined} onClick={() => setSource("meta")}><Megaphone aria-hidden="true" size={15}/>Meta Ads</button><button type="button" className={source === "ga4" ? "active" : ""} aria-current={source === "ga4" ? "page" : undefined} onClick={() => setSource("ga4")}><BarChart3 aria-hidden="true" size={15}/>Google Analytics</button></nav>{source === "meta" ? meta : ga4}</>;
}
