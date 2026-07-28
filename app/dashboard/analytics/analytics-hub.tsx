"use client";

import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, Camera, Globe2, Megaphone } from "lucide-react";
import { analyticsSource, type AnalyticsSource } from "@/lib/analytics/source";
import styles from "./analytics-dashboard.module.css";

export function AnalyticsHub({ initialSource, meta, googleAds, ga4, social }: { initialSource: AnalyticsSource; meta: ReactNode; googleAds: ReactNode; ga4: ReactNode; social: ReactNode }) {
  const router = useRouter(); const searchParams = useSearchParams(); const source = analyticsSource(searchParams.get("source") ?? initialSource);
  const setSource = (next: AnalyticsSource) => { const params = new URLSearchParams(searchParams.toString()); params.set("source", next); router.replace(`/dashboard/analytics?${params.toString()}`, { scroll: false }); };
  return <><nav className={styles.workspaceNav} aria-label="Analytics source"><span className={styles.workspaceLabel}>Analytics</span><div className={styles.sourceTabs}><button type="button" data-active={source === "meta"} aria-current={source === "meta" ? "page" : undefined} onClick={() => setSource("meta")}><Megaphone aria-hidden="true" size={14}/>Meta Ads</button><button type="button" data-active={source === "google-ads"} aria-current={source === "google-ads" ? "page" : undefined} onClick={() => setSource("google-ads")}><BarChart3 aria-hidden="true" size={14}/>Google Ads</button><button type="button" data-active={source === "ga4"} aria-current={source === "ga4" ? "page" : undefined} onClick={() => setSource("ga4")}><Globe2 aria-hidden="true" size={14}/>Google Analytics</button><button type="button" data-active={source === "social"} aria-current={source === "social" ? "page" : undefined} onClick={() => setSource("social")}><Camera aria-hidden="true" size={14}/>Social Media</button></div></nav>{source === "meta" ? meta : source === "google-ads" ? googleAds : source === "ga4" ? ga4 : social}</>;
}
