import type { Metadata } from "next";
import Link from "next/link";
import { CarFront, FileText, Layers3 } from "lucide-react";
import { DataTable, MetricCard, SectionHeader } from "../../dashboard-ui";
import styles from "./seo.module.css";

export const metadata: Metadata = { title: "SEO | Boland Marketing Copilot" };

const website = "https://www.bolandcarlow.ie";
const consoleProperty = "https://search.google.com/search-console?resource_id=sc-domain%3Abolandcarlow.ie";
const pages = {
  home: { label: "Homepage", href: `${website}/` },
  used: { label: "Used stock", href: `${website}/search` },
  sorted: { label: "Sorted stock", href: `${website}/search?orderby=-` },
  kodiaqStock: { label: "Used Škoda Kodiaq stock", href: `${website}/search?make_id=132&model_id=1532` },
  peaq: { label: "2027 Škoda Peaq listing", href: `${website}/vehicle?id=kpyjP` },
  vehicle: { label: "Sample Škoda Kodiaq listing", href: `${website}/vehicle?id=e0Ln8` },
  kodiaq: { label: "New Škoda Kodiaq model page", href: `${website}/new-brands/skoda/kodiaq` },
  sitemap: { label: "Sitemap", href: `${website}/sitemap` },
  robots: { label: "robots.txt", href: `${website}/robots.txt` },
  expired: { label: "Removed Škoda Octavia listing", href: `${website}/vehicle?id=wdeq2` }
};

const priorities = [
  {
    title: "Correct the Škoda Peaq search title and availability",
    finding: "The 2027 listing says Coming 2027 and Order Now. Its page title says Used, and its structured data says InStock even though it identifies the car as new.",
    action: "Confirm the actual availability. Align the title, visible listing and structured data. Use PreOrder if customers can order it ahead of delivery, and check other upcoming models that share the template.",
    links: [pages.peaq]
  },
  {
    title: "Give sort-only stock URLs one preferred page",
    finding: "The main used-stock page and its sorted version share a title and description. Each marks itself as the preferred URL, and both surfaced in public search results.",
    action: "Point the canonical tag on the sort-only URL to /search and keep the sort usable. Review make and model filters separately when they serve a distinct search, such as Used Škoda Kodiaq in Carlow.",
    links: [pages.used, pages.sorted, pages.kodiaqStock]
  },
  {
    title: "Scope dedicated pages for used EVs and seven-seaters",
    finding: "The audited sitemap listed individual cars and new-car model pages. Dedicated used electric-car and seven-seater pages did not appear in it.",
    action: "Use live matching stock, a unique title, one clear main heading and a short local introduction. Link both pages from Used Cars and keep sold stock out of the results.",
    links: [pages.used, pages.sitemap]
  },
  {
    title: "Verify indexing, sitemap processing and mobile speed",
    finding: "The sitemap loaded, and robots.txt did not advertise it. Google’s sitemap processing and canonical choices were unverified. The mobile speed test did not return a usable result.",
    action: "Confirm /sitemap in Search Console, inspect Google’s selected canonical for the sort-only stock URL, and run mobile PageSpeed tests on the homepage, used-stock page and a live vehicle listing. Record the results before changing templates.",
    links: [pages.sitemap, pages.robots, pages.home, pages.used, pages.vehicle]
  }
];

const opportunities = [
  { query: "Used electric cars in Carlow", content: "Show live cash prices, battery health where verified, charging details and remaining battery warranty." },
  { query: "Seven-seater cars in Carlow", content: "Confirm seat count on each car and explain third-row access, luggage space and child-seat positions." },
  { query: "Used cars under €30,000", content: "Make the price filter easy to use, show the full cash price and keep the shortlist tied to available stock." },
  { query: "New and used Škoda Kodiaq", content: "Connect the existing new-model and used-stock pages. Include Carlow availability, pricing, test drives and model comparisons." }
];

function SiteLinks({ links }: { links: readonly { label: string; href: string }[] }) {
  return <ul className={styles.links}>{links.map(({ label, href }) => <li key={href}>
    <a className="button" href={href} target="_blank" rel="noreferrer">{label}</a>
  </li>)}</ul>;
}

export default function SeoPage() {
  return <>
    <section className="section card section-card" aria-label="Boland Carlow SEO audit">
      <SectionHeader title="SEO" description="Public website audit for bolandcarlow.ie · 21 December 2026"
        action={<a className="button" href={pages.home.href} target="_blank" rel="noreferrer">Open public website</a>}/>
      <div className="website-kpi-grid">
        <MetricCard icon={FileText} label="URLs in the sitemap" value="293" detail="Public sitemap snapshot"/>
        <MetricCard icon={CarFront} label="Vehicle URLs in the sitemap" value="217" detail="Individual stock listings"/>
        <MetricCard icon={Layers3} label="New-car brand hubs" value="4" detail="Škoda, Volvo, Peugeot and Mazda"/>
      </div>
      <ul className={styles.checks}>
        <li>The homepage targets new and used cars in Carlow, includes dealership structured data, and redirects other host variants to the HTTPS www address.</li>
        <li>Brand and model pages have descriptive titles. Sampled vehicle pages have individual titles, canonical URLs and structured data for price and availability.</li>
        <li>One older Octavia URL returned a proper 404 and was absent from the sitemap. The search result for it can take time to disappear.</li>
      </ul>
      <SiteLinks links={[pages.home, pages.sitemap, pages.kodiaq, pages.expired]}/>
    </section>

    <section className="section card section-card" aria-label="SEO work for the website provider">
      <SectionHeader title="Website provider priorities"/>
      <ol className={styles.priorities}>
        {priorities.map(({ title, finding, action, links }) => <li key={title}>
          <h3>{title}</h3>
          <p>{finding}</p>
          <p><strong>Provider action</strong> {action}</p>
          <SiteLinks links={links}/>
        </li>)}
      </ol>
    </section>

    <section className="section card section-card" aria-label="Website content opportunities">
      <SectionHeader title="Content opportunities" description="Use the current Irish keyword report to choose topics, then check available stock before publishing."
        action={<Link className="button" href="/dashboard/market-intelligence/search-demand">Open Search Demand</Link>}/>
      <DataTable label="Search topics and useful website content">
        <thead><tr><th scope="col">Buyer search</th><th scope="col">What the page should answer</th></tr></thead>
        <tbody>{opportunities.map(({ query, content }) => <tr key={query}><th scope="row">{query}</th><td>{content}</td></tr>)}</tbody>
      </DataTable>
    </section>

    <section className="section card section-card" aria-label="SEO measurement and follow-up checks">
      <SectionHeader title="Measurement and follow-up" action={<a className="button" href={consoleProperty} target="_blank" rel="noreferrer">Open Search Console</a>}/>
      <ul className={styles.checks}>
        <li><strong>Search Console access.</strong> The audit could not verify Google’s clicks, impressions, rankings or indexing coverage. A property owner can grant Restricted access to the existing Copilot reader.</li>
        <li><strong>Weekly reporting.</strong> Use the Ireland filter and compare organic clicks, impressions and click-through rate by query and landing page. Check dealership-name searches separately from buying searches such as &quot;used electric cars&quot;.</li>
        <li><strong>Google AI visibility.</strong> Review AI Overviews and AI Mode by landing page in Search Demand once the property is connected.</li>
        <li><strong>Template quality.</strong> Check for one descriptive main heading on brand hubs and stock detail pages. Give useful vehicle photos descriptive alt text and leave decorative images with empty alt text.</li>
        <li><strong>Enquiries.</strong> Use GA4 to verify which organic landing pages lead to calls, enquiry forms or test-drive requests where those actions are tracked.</li>
      </ul>
      <SiteLinks links={[
        { label: "Google’s sitemap guide", href: "https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap" },
        { label: "Google’s stock filter guidance", href: "https://developers.google.com/crawling/docs/faceted-navigation" },
        { label: "PageSpeed Insights", href: "https://pagespeed.web.dev/" }
      ]}/>
    </section>
  </>;
}
