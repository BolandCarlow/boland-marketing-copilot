import { ArrowRight, CarFront, Clock3, ExternalLink, TrendingUp } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { rankStock, stockInsightLimit, usedStock } from "@/lib/stock/insights";
import { ageingThreshold, euro, marketplaces, stockAge, stockDate, vehicleName, type Marketplace, type StockInsight, type StockVehicle } from "@/lib/stock/model";
import type { StockInventory, StockReport } from "@/lib/stock/store";
import { EmptyState, MetricCard, PageHeader, SectionHeader, StatusBadge } from "../dashboard-ui";
import { RefreshInsights, StockTable, StockUpload } from "./stock-controls";
import styles from "./stock.module.css";

const reportTime = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin" });
const number = new Intl.NumberFormat("en-IE");

function marketplaceLinks(car: StockVehicle): Record<Marketplace, string> {
  const slug = (value: string) => encodeURIComponent(value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
  const make = slug(car.make);
  const model = slug(car.model);
  const modelPath = `${make}/${make === "mazda" && model === "3" ? "mazda3" : model}`;
  return {
    DoneDeal: `https://www.donedeal.ie/cars/${modelPath}`,
    Carzone: `https://www.carzone.ie/used-cars/${modelPath}`,
    CarsIreland: `https://www.carsireland.ie/used-cars/${modelPath}`
  };
}

function VehicleInsight({ car, insight }: { car: StockVehicle; insight: StockInsight }) {
  const links = marketplaceLinks(car);
  const tone = ["Ageing stock", "Long-running advert", "Check market price", "Review price", "Missing price"].includes(insight.label) ? "warning"
    : insight.label === "Stock review" ? "neutral" : "connected";
  return <article className={styles.insight}>
    <header>
      <div>
        <StatusBadge status={tone}>{insight.label}</StatusBadge>
        <h3>{vehicleName(car)}</h3>
        <p>{[car.trim, car.condition, car.kilometres == null ? "" : `${number.format(car.kilometres)} km`].filter(Boolean).join(" · ")}</p>
      </div>
      <div className={styles.price}><strong>{car.askingPrice == null ? "Price unavailable" : euro.format(car.askingPrice)}</strong>{car.stockNumber || car.registration ? <span>{car.stockNumber || car.registration}</span> : null}</div>
    </header>
    <ul className={styles.reasons}>{insight.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
    <p className={styles.action}><ArrowRight size={15} aria-hidden="true"/>{insight.action}</p>
    {insight.examples.length ? <details className={styles.comparables}>
      <summary>Comparable dealer ads{insight.median == null ? "" : ` · ${euro.format(insight.median)} median`}</summary>
      <ul>{insight.examples.map(example => <li key={example.url}>
        <a href={example.url} target="_blank" rel="noopener noreferrer">{example.dealer} <ExternalLink size={12} aria-hidden="true"/></a>
        <span>{[example.source, example.year, example.trim, example.kilometres == null ? null : `${number.format(example.kilometres)} km`].filter(Boolean).join(" · ")}</span>
        <strong>{euro.format(example.askingPrice)}</strong>
      </li>)}</ul>
    </details> : null}
    <div className={styles.searchLinks} aria-label="Search marketplaces">
      {car.carzone ? <a href={`${links.Carzone}/fpa/${car.carzone.adId}`} target="_blank" rel="noopener noreferrer">Your Carzone advert<ExternalLink size={12} aria-hidden="true"/></a> : null}
      {marketplaces.map(source => <a key={source} href={links[source]} target="_blank" rel="noopener noreferrer">{source}<ExternalLink size={12} aria-hidden="true"/></a>)}
    </div>
  </article>;
}

export default async function StockListPage() {
  const supabase = await createClient();
  const today = stockDate();
  const { data: inventory, error } = await supabase.from("stock_list_inventory")
    .select("revision, vehicles, uploaded_at").eq("id", 1).maybeSingle<StockInventory>();
  const { data: report } = inventory ? await supabase.from("stock_list_insights")
    .select("cards, coverage, generated_at").eq("inventory_revision", inventory.revision).eq("report_date", today).maybeSingle<StockReport>()
    : { data: null };
  const vehicles = inventory?.vehicles ?? [];
  const carByKey = new Map(vehicles.map(car => [car.key, car]));
  const usedKeys = new Set(usedStock(vehicles).map(car => car.key));
  const saved = (report?.cards ?? []).filter(card => usedKeys.has(card.key));
  const savedKeys = new Set(saved.map(card => card.key));
  const insights = [...saved, ...rankStock(vehicles.filter(car => !savedKeys.has(car.key)), [], today)].slice(0, stockInsightLimit);
  const ageing = vehicles.filter(car => stockAge(car, today).days >= ageingThreshold).length;
  const carzoneDate = vehicles.find(car => car.carzone)?.carzone?.reportDate;
  const priced = vehicles.filter(car => car.askingPrice !== null).length;
  const marketConnected = report?.coverage.some(source => source.state === "current");
  const marketConfigured = Boolean(process.env.STOCK_MARKET_FEED_URL);
  const tableRows = vehicles.map(({ key, stockNumber, registration, make, model, year, trim, condition, kilometres, askingPrice, receivedOn, firstSeenOn, carzone }) =>
    ({ key, stockNumber, registration, make, model, year, trim, condition, kilometres, askingPrice, receivedOn, firstSeenOn, carzone }));

  return <div className={styles.page}>
    <PageHeader title="Stock List" description="Manage the active Boland Carlow stock list and see which cars to market today."
      meta={inventory ? `Stock uploaded ${reportTime.format(new Date(inventory.uploaded_at))}` : undefined}/>
    {error ? <EmptyState icon={CarFront} title="Stock List is temporarily unavailable" description="Try again shortly."/> : <>
      <StockUpload revision={inventory?.revision ?? ""}/>
      {inventory ? <div className={styles.metrics}>
        <MetricCard icon={CarFront} label="Active vehicles" value={number.format(vehicles.length)}/>
        <MetricCard icon={Clock3} label={carzoneDate ? "60+ days advertised" : "60+ days in stock"} value={number.format(ageing)} tone={ageing ? "warning" : "muted"}/>
        <MetricCard icon={TrendingUp} label="Vehicles with asking prices" value={number.format(priced)}/>
      </div> : null}
      <section className={styles.section} aria-label="Stock Marketing Insights">
        <SectionHeader title="Stock Marketing Insights" description={`Up to ${stockInsightLimit} used cars to focus on each day.`}
          action={inventory ? <RefreshInsights/> : undefined}/>
        {inventory ? <>
          <div className={styles.marketStatus}>
            <div className={styles.sources}>
              {marketplaces.map(name => {
                const source = report?.coverage.find(item => item.source === name);
                const current = source?.state === "current";
                return <StatusBadge key={name} status={current ? "connected" : "neutral"}>
                  {name} · {current ? `${number.format(source.listings)} dealer ads` : marketConfigured ? "Awaiting current data" : "Feed not connected"}
                </StatusBadge>;
              })}
            </div>
            <p>{carzoneDate ? `Carzone export for ${carzoneDate}.` : report ? `Updated ${reportTime.format(new Date(report.generated_at))}.` : "Today’s shortlist is based on the uploaded stock."}
              {marketConnected ? " Price comparisons use advertised asking prices." : " Use the marketplace links to check comparable ads."}</p>
          </div>
          {insights.length ? <div className={styles.insightGrid}>
            {insights.map(insight => {
              const car = carByKey.get(insight.key);
              return car ? <VehicleInsight key={car.key} car={car} insight={insight}/> : null;
            })}
          </div> : <EmptyState icon={CarFront} title="No used cars identified" description="Check the condition and odometer in the stock export."/>}
        </> : <EmptyState icon={CarFront} title="Upload your first stock list" description="Use a Carzone export or include asking price, stock age, model year, trim, mileage and equipment in your own file."/>}
      </section>
      {inventory ? <section className={styles.section} aria-label="Current stock">
        <SectionHeader title="Current stock"/>
        <StockTable vehicles={tableRows} today={today}/>
      </section> : null}
    </>}
  </div>;
}
