import Link from "next/link";
import type { LinkedGoogleAdsCampaign } from "@/lib/integrations/google-analytics";
import { DashboardEmpty, DashboardFrame, DashboardKpi, DashboardKpis, DashboardPanel, DashboardTable } from "./analytics-dashboard";

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const number = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 2 });

export function GoogleAdsAnalyticsDashboard({ campaigns, status, message }: {
  campaigns: LinkedGoogleAdsCampaign[] | null;
  status: string;
  message?: string;
}) {
  const totals = (campaigns ?? []).reduce((total, row) => ({
    spend: total.spend + row.spend,
    clicks: total.clicks + row.clicks,
    keyEvents: total.keyEvents + row.keyEvents
  }), { spend: 0, clicks: 0, keyEvents: 0 });

  return (
    <DashboardFrame title="Google Ads performance" detail="Carlow campaigns · Last 30 complete days · Google Analytics reporting" status={status}>
      {campaigns ? (
        <DashboardKpis>
          <DashboardKpi label="Ads spend" value={money.format(totals.spend)}/>
          <DashboardKpi label="Ads clicks" value={number.format(totals.clicks)}/>
          <DashboardKpi label="Cost per click" value={totals.clicks > 0 ? money.format(totals.spend / totals.clicks) : "—"}/>
          <DashboardKpi label="GA4 key events" value={number.format(totals.keyEvents)}/>
        </DashboardKpis>
      ) : null}
      <DashboardPanel title="Campaign performance">
        {campaigns?.length ? (
          <DashboardTable>
            <thead><tr><th scope="col">Campaign</th><th scope="col">Ads spend</th><th scope="col">Ads clicks</th><th scope="col">GA4 key events</th></tr></thead>
            <tbody>{campaigns.map((row) => (
              <tr key={row.id + ":" + row.name}>
                <th scope="row">{row.name}</th>
                <td>{money.format(row.spend)}</td>
                <td>{number.format(row.clicks)}</td>
                <td>{number.format(row.keyEvents)}</td>
              </tr>
            ))}</tbody>
          </DashboardTable>
        ) : (
          <DashboardEmpty
            title={campaigns ? "No Carlow campaign activity" : status}
            description={message ?? "No Carlow campaign rows were returned for this period."}
            action={campaigns ? undefined : <Link className="button" href="/dashboard/settings/integrations">View integrations</Link>}
          />
        )}
      </DashboardPanel>
    </DashboardFrame>
  );
}
