import { BarChart3 } from "lucide-react";
import Link from "next/link";
import { buildKeywordTargets, type KeywordMetric, type KeywordReport } from "@/lib/search-demand-keywords";
import { createClient } from "@/lib/supabase/server";
import { dateBefore, euro, stockDate } from "@/lib/stock/model";
import type { StockInventory } from "@/lib/stock/store";
import { DataTable, EmptyState, SectionHeader } from "../../dashboard-ui";
import { KeywordUpload } from "./keyword-upload";
import styles from "./search-demand.module.css";

const date = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "Europe/Dublin" });
const month = new Intl.DateTimeFormat("en-IE", { month: "long", year: "numeric", timeZone: "UTC" });
const number = new Intl.NumberFormat("en-IE");
const weekLabel = () => {
  const today = stockDate();
  return date.format(new Date(dateBefore(today, (new Date(today).getUTCDay() + 6) % 7)));
};

function value(value: number | null) {
  return value == null ? "—" : number.format(value);
}

function change(value: number | null) {
  return value == null ? "—" : `${value > 0 ? "+" : ""}${number.format(value)}%`;
}

function trendLink(keywords: KeywordMetric[]) {
  const q = keywords.slice(0, 5).map(row => row.keyword).join(",");
  return `https://trends.google.com/trends/explore?${new URLSearchParams({ q, geo: "IE", date: "now 7-d" })}`;
}

function MetricRows({ keywords }: { keywords: KeywordMetric[] }) {
  return <tbody>{keywords.map(row => <tr key={row.keyword}>
    <th scope="row">{row.keyword}</th><td>{value(row.average)}</td><td>{value(row.latest)}</td>
    <td>{change(row.threeMonthChange)}</td><td>{change(row.yearChange)}</td>
  </tr>)}</tbody>;
}

export async function IrelandKeywordReport() {
  const supabase = await createClient();
  const [{ data: report, error }, { data: inventory }] = await Promise.all([
    supabase.from("ireland_keyword_reports").select("period_start, period_end, checked_at, keywords")
      .order("period_end", { ascending: false }).order("checked_at", { ascending: false }).limit(1)
      .maybeSingle<KeywordReport & { checked_at: string }>(),
    supabase.from("stock_list_inventory").select("vehicles, uploaded_at").eq("id", 1)
      .maybeSingle<Pick<StockInventory, "vehicles" | "uploaded_at">>()
  ]);

  if (!report) return <section className="section card section-card" aria-label="Irish keyword research">
    <SectionHeader title="Weekly keyword and model targets" description="Irish Google Search demand for the cars you can market in Carlow."/>
    <EmptyState icon={BarChart3} title={error ? "Keyword report unavailable" : "Add an Irish keyword report"}
      description="Upload Ireland’s historical search estimates from Google Keyword Planner to rank buying themes and match them to your stock."/>
    <KeywordUpload/>
  </section>;

  const latestMonth = month.format(new Date(report.period_end));
  const { recommendations, shortlist, growth, topKeywords } = buildKeywordTargets(report.keywords, inventory?.vehicles ?? []);
  return <section className={`section card section-card ${styles.report}`} aria-label="Irish keyword research">
    <SectionHeader title="Weekly keyword and model targets" description={`Week of ${weekLabel()} · Google Search in Ireland`}
      action={<Link className="button" href="/dashboard/stock-list">Open Stock List</Link>}/>
    <p className={styles.source}>Google Keyword Planner estimates for {month.format(new Date(report.period_start))} to {latestMonth}. Checked {date.format(new Date(report.checked_at))}.
      {inventory ? ` Stock uploaded ${date.format(new Date(inventory.uploaded_at))}.` : " Upload stock to see matching cars."} Google publishes estimates monthly and may group close variants.</p>

    <div className={styles.themes}>
      {recommendations.map(theme => <article key={theme.title} className={styles.theme}>
        <h3>{theme.title}</h3>
        <dl className={styles.keywords}>
          {theme.keywords.filter(row => row.average != null).slice(0, 4).map(row => <div key={row.keyword}>
            <dt>{row.keyword}</dt><dd>{value(row.average)}<span> / mo</span></dd>
          </div>)}
        </dl>
        {theme.title === "Seven-seaters and diesel SUVs" ? <p className="small">{theme.keywords.filter(row => /diesel/.test(row.keyword)).map(row => `${row.keyword} · ${value(row.average)}/mo`).join(" · ")}</p> : null}
        <p>{theme.action}</p>
        {theme.modelTargets.length ? <ul className={styles.models} aria-label="Models in the uploaded stock list">
          {theme.modelTargets.map(model => <li key={model.label}>
            <strong>{model.label}</strong> · {model.stockCount} in stock{model.priceFrom == null ? "" : ` · from ${euro.format(model.priceFrom)}`}
          </li>)}
        </ul> : <p className="small">No matching models in the uploaded stock list.</p>}
        {theme.keywords.length ? <a className={styles.compare} href={trendLink(theme.keywords)} target="_blank" rel="noreferrer">Compare the last 7 days in Google Trends</a> : null}
      </article>)}
    </div>

    <div className={styles.detail}>
      <SectionHeader title="Models to target" description={`Ranked by estimated searches in ${latestMonth}, with matches from your uploaded stock.`}/>
      {growth ? <p className={styles.growth}><strong>{growth.label}</strong> · {value(growth.metric.latest)} searches in {latestMonth} · {change(growth.metric.threeMonthChange)} over three months.{growth.vehicles.length ? " Feature it in model-specific ads and search content." : " Check availability before promoting it."}</p> : null}
      <DataTable label="Model targets based on Irish Google searches">
        <thead><tr><th>Model</th><th>Avg. monthly</th><th>{latestMonth}</th><th>3-month change</th><th>Matching stock</th></tr></thead>
        <tbody>{shortlist.map(model => <tr key={model.id}>
          <th scope="row">{model.label}</th><td>{value(model.metric.average)}</td><td>{value(model.metric.latest)}</td>
          <td>{change(model.metric.threeMonthChange)}</td><td>{model.vehicles.length ? `${model.vehicles.length} in stock` : "Check availability"}</td>
        </tr>)}</tbody>
      </DataTable>
    </div>

    <details className={styles.detail}>
      <summary>All tracked buying keywords</summary>
      <DataTable label="Irish vehicle buying keyword estimates">
        <thead><tr><th>Keyword</th><th>Avg. monthly</th><th>{latestMonth}</th><th>3-month change</th><th>Year over year</th></tr></thead>
        <MetricRows keywords={topKeywords}/>
      </DataTable>
    </details>
    <KeywordUpload/>
  </section>;
}
