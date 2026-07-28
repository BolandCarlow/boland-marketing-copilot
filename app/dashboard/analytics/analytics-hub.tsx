"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, Camera, Globe2, Megaphone } from "lucide-react";
import { analyticsSource, type AnalyticsSource } from "@/lib/analytics/source";

export function AnalyticsHub({ initialSource, meta, googleAds, ga4, social }: { initialSource: AnalyticsSource; meta: ReactNode; googleAds: ReactNode; ga4: ReactNode; social: ReactNode }) {
  const router = useRouter(); const searchParams = useSearchParams(); const source = analyticsSource(searchParams.get("source") ?? initialSource);
  const setSource = (next: AnalyticsSource) => { const params = new URLSearchParams(searchParams.toString()); params.set("source", next); router.replace(`/dashboard/analytics?${params.toString()}`, { scroll: false }); };
  return <><nav className="analytics-source-tabs" aria-label="Analytics source"><button type="button" className={source === "meta" ? "active" : ""} aria-current={source === "meta" ? "page" : undefined} onClick={() => setSource("meta")}><Megaphone aria-hidden="true" size={15}/>Meta Ads</button><button type="button" className={source === "google-ads" ? "active" : ""} aria-current={source === "google-ads" ? "page" : undefined} onClick={() => setSource("google-ads")}><BarChart3 aria-hidden="true" size={15}/>Google Ads</button><button type="button" className={source === "ga4" ? "active" : ""} aria-current={source === "ga4" ? "page" : undefined} onClick={() => setSource("ga4")}><Globe2 aria-hidden="true" size={15}/>Google Analytics</button><button type="button" className={source === "social" ? "active" : ""} aria-current={source === "social" ? "page" : undefined} onClick={() => setSource("social")}><Camera aria-hidden="true" size={15}/>Social Media</button></nav>{source === "meta" ? meta : source === "google-ads" ? googleAds : source === "ga4" ? ga4 : social}</>;
}
