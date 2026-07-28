import { Activity, BadgeEuro, Eye, MousePointerClick, Target, TrendingUp } from "lucide-react";
import { ChartCard, DataTable, EmptyState, MetricCard, PageHeader, StatusBadge } from "../dashboard-ui";

const pendingKpis = [
  [BadgeEuro, "Spend"], [Eye, "Impressions"], [MousePointerClick, "Clicks"],
  [Target, "Conversions"], [Activity, "CTR"], [BadgeEuro, "CPC"]
] as const;

export function GoogleAdsAnalyticsDashboard() {
  return <><PageHeader eyebrow="Analytics" title="Google Ads performance" description="Paid-search performance in the same executive reporting layout." meta={<StatusBadge status="pending">Connection preparation</StatusBadge>}/><section className="analytics-kpi-grid" aria-label="Google Ads KPIs">{pendingKpis.map(([icon, label]) => <MetricCard key={label} icon={icon} label={label} value="—" tone="muted" detail="Awaiting connection"/>)}</section><section className="section"><ChartCard title="Google Ads Performance Trend" description="Daily paid-search performance will appear after the first sync." icon={TrendingUp}><div className="analytics-chart-empty">Connect Google Ads to display a daily performance trend.</div></ChartCard></section><section className="section two-grid"><ChartCard title="Campaign Summary" description="Campaign-level spend, clicks, and conversions."><EmptyState icon={BadgeEuro} title="No campaign data" description="Connect a Google Ads account to populate this summary."/></ChartCard><ChartCard title="Channel Summary" description="Search performance by available channel."><EmptyState icon={Activity} title="No channel data" description="Channel reporting will appear after the first sync."/></ChartCard></section><section className="section"><ChartCard title="Campaign Details" description="Full paid-search campaign performance table."><DataTable label="Google Ads campaign details"><thead><tr><th>Campaign</th><th>Spend</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Conversions</th></tr></thead><tbody><tr><td colSpan={6}>Connect Google Ads to load campaign details.</td></tr></tbody></DataTable></ChartCard></section></>;
}
