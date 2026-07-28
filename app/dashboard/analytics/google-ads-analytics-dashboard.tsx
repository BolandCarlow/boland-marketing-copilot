import { BadgeEuro } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "../dashboard-ui";

export function GoogleAdsAnalyticsDashboard() {
  return <><PageHeader eyebrow="Analytics" title="Google Ads performance" description="A focused workspace for paid-search reporting." meta={<StatusBadge status="pending">Connection preparation</StatusBadge>}/><section className="section"><EmptyState icon={BadgeEuro} title="Google Ads is being prepared" description="Connect a Google Ads account to review paid-search performance in this workspace."/></section></>;
}
