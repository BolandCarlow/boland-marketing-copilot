import { BrainCircuit, Search, TrendingUp } from "lucide-react";
import { getWeeklySearchDemand, type SearchSection } from "@/lib/search-demand";
import { DataTable, EmptyState, SectionHeader } from "../../dashboard-ui";
import { IrelandKeywordReport } from "./keyword-report";

const date = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "Europe/Dublin" });
const number = new Intl.NumberFormat("en-IE");
const irelandTrends = "https://trends.google.com/trending?geo=IE";
const chartTerms = ["used cars", "electric cars", "hybrid cars", "7 seater cars", "car finance"];
const propertyParam = "resource_id=sc-domain%3Abolandcarlow.ie";
const consoleUrl = `https://search.google.com/search-console/performance/search-analytics?${propertyParam}`;
const consoleAiUrl = `https://search.google.com/search-console/performance/search-analytics/ai?${propertyParam}`;
const watchlist = [
  { term: "used cars Carlow", question: "Where can I compare used automatic cars in Carlow under €25,000?", action: "Create a local stock page with live prices, automatic filters, warranty and a test-drive link." },
  { term: "used electric cars Ireland", question: "What should I check before buying a used electric car in Ireland?", action: "Publish a used EV checklist covering battery health, warranty, charging speed and test drives." },
  { term: "hybrid vs plug-in hybrid", question: "Which makes more sense in Ireland if I can’t charge at home, hybrid or plug-in hybrid?", action: "Compare charging needs, typical journeys and running costs. Link to available hybrid and plug-in models." },
  { term: "7 seater family car", question: "Which used seven-seaters have room for three child seats?", action: "Show the second and third rows on a 5008 or Kodiaq walkaround. Confirm ISOFIX positions for each trim." },
  { term: "car finance Carlow", question: "What deposit and mileage limits should I compare for HP and PCP?", action: "Publish a plain-language comparison of deposit, total payable, mileage limits and optional final payment." }
];

function trendLink(...terms: string[]) {
  const params = new URLSearchParams({ geo: "IE", date: "now 7-d", q: terms.join(",") });
  return `https://trends.google.com/trends/explore?${params}`;
}

function trendChartUrl() {
  const comparisonItem = chartTerms.map(keyword => ({ keyword, geo: "IE", time: "now 7-d" }));
  const params = new URLSearchParams({
    req: JSON.stringify({ comparisonItem, category: 0, property: "" }),
    tz: "0", eq: new URL(trendLink(...chartTerms)).search.slice(1), hl: "en-IE"
  });
  return `https://trends.google.com/trends/embed/explore/TIMESERIES?${params}`;
}

function searchAction(query: string) {
  if (/finance|pcp|hire purchase|deposit/i.test(query)) return "Answer on the finance page. Explain the deposit, total payable and any final payment.";
  if (/trade[- ]?in|valuation/i.test(query)) return "Add a trade-in valuation link and explain what buyers should bring.";
  if (/\b(?:used|for sale|under|near me|carlow)\b/i.test(query)) return "Match the query to a local stock page with a cash price, mileage and test-drive link.";
  if (/\b(?:vs|versus|best|range|charg|reliab|running costs)/i.test(query)) return "Answer the comparison directly and link to vehicles that fit the buyer’s needs.";
  return "Use the query in the most relevant page title and add a direct answer near the top of the page.";
}

function SearchResults({ section, isAi = false }: { section: SearchSection; isAi?: boolean }) {
  const icon = isAi ? BrainCircuit : Search;
  if (section.state === "not-connected") return <EmptyState icon={icon} title="Connect Google Search Console" description="Add read-only access to the bolandcarlow.ie property to see measured performance for searches from Ireland."/>;
  if (section.state === "access-required") return <EmptyState icon={icon} title="Search Console property access needed" description="Google denied Copilot access to bolandcarlow.ie. A property owner can grant Restricted access to the Copilot service account in Search Console."/>;
  if (section.state === "configuration-required") return <EmptyState icon={icon} title="Search Console configuration needs attention" description="Check the production reporting credential, property identifier and Google Search Console API settings."/>;
  if (section.state === "unavailable") return <EmptyState icon={icon} title="Search Console could not refresh" description="Google did not return this report. Please try again later."/>;
  if (!section.rows.length) return <EmptyState icon={icon} title={isAi ? "No Google AI pages reported for this week" : "No Google queries reported for this week"} description="Google may withhold low-volume data."/>;
  return <DataTable label={isAi ? "Pages shown in Google AI results" : "Google queries from Ireland"}>
    <thead><tr><th>{isAi ? "Page" : "Search query"}</th><th>Impressions</th><th>Clicks</th><th>Action</th></tr></thead>
    <tbody>{section.rows.map(row => <tr key={row.name}>
      <th scope="row">{row.name}</th><td>{number.format(row.impressions)}</td><td>{number.format(row.clicks)}</td>
      <td>{isAi ? "Keep vehicle details current and put the clearest answer and source facts near the top of the page." : searchAction(row.name)}</td>
    </tr>)}</tbody>
  </DataTable>;
}

export default async function SearchDemandPage() {
  const { period, trends, google, ai } = await getWeeklySearchDemand();
  const dateRange = `${date.format(new Date(period.start))} to ${date.format(new Date(period.end))}`;
  return <>
    <IrelandKeywordReport/>
    <section className="section card section-card" aria-label="Irish Google Trends">
      <SectionHeader title="Search Demand" description="Irish motoring trends, queries that surface Boland Carlow, and content ideas for Google and AI search."/>
      <h3>Google Trends in Ireland</h3>
      <p className="small">Live relative interest over the past seven days. Google Trends uses a 0–100 scale for the terms in the chart.</p>
      <iframe title="Google Trends interest over time for car searches in Ireland" src={trendChartUrl()}
        width="100%" height="360" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups" style={{ border: 0, borderRadius: 12 }}/>
      <div>
        <a className="button" href={trendLink(...chartTerms)} target="_blank" rel="noreferrer">Explore the seven-day comparison</a>{" "}
        <a className="button" href={irelandTrends} target="_blank" rel="noreferrer">Open Trending Now for Ireland</a>
      </div>
      {trends?.terms.length ? <details>
        <summary>Motoring topics in Trending Now · {date.format(new Date(trends.checkedAt))}</summary>
        <ul>{trends.terms.map(term => <li key={term}><a href={trendLink(term)} target="_blank" rel="noreferrer">{term}</a></li>)}</ul>
      </details> : null}
    </section>
    <section className="section card section-card" aria-label="Google search queries">
      <SectionHeader title="Google search queries" description={`Boland Carlow website impressions and clicks from Ireland, ${dateRange}. Refreshes weekly on Thursdays.`}
        action={<a className="button" href={consoleUrl} target="_blank" rel="noreferrer">Open Search Console</a>}/>
      <SearchResults section={google}/>
    </section>
    <section className="section card section-card" aria-label="Google AI visibility">
      <SectionHeader title="Google AI visibility" description={`Page impressions and clicks from AI Overviews and AI Mode in Ireland, ${dateRange}.`}
        action={<a className="button" href={consoleAiUrl} target="_blank" rel="noreferrer">Open Google’s AI report</a>}/>
      <SearchResults section={ai} isAi/>
    </section>
    <section className="section card section-card" aria-label="Keyword and question ideas">
      <SectionHeader title="Keywords and questions to test" description="Open a keyword in Google Trends to check interest. The questions are topics to test in AI search and answer on the website."/>
      <DataTable label="Keyword and question ideas">
        <thead><tr><th>Keyword</th><th>Buyer question</th><th>Content idea</th></tr></thead>
        <tbody>{watchlist.map(({ term, question, action }) => <tr key={term}>
          <th scope="row"><a href={trendLink(term)} target="_blank" rel="noreferrer">{term}</a></th><td>{question}</td><td>{action}</td>
        </tr>)}</tbody>
      </DataTable>
      <p className="small"><TrendingUp aria-hidden="true" size={14}/> Google Trends compares relative interest. Search Console measures appearances for your website.</p>
    </section>
  </>;
}
