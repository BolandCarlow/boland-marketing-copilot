import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DataTable, PageHeader, SectionHeader } from "../dashboard-ui";
import { BudgetForm, InvoiceForm } from "./spend-forms";
import { invoiceIdPattern, isSpendCategory, parseSpendYear, spendBrands, spendCategories, todayInDublin, type Invoice, type SpendBrand, type SpendCategory } from "./spend-data";
import styles from "./spend.module.css";

type SpendParams = { year?: string; category?: string; edit?: string; page?: string };
type CategoryTotal = { category: SpendCategory; spent: number; invoice_count: number };
type BrandBudgetRow = { brand: SpendBrand["id"]; amount: number };
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const percent = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "UTC" });
const pageSize = 25;
const budgetGroups = [
  ...spendBrands,
  { id: "general", label: "General marketing", categories: ["general"] }
] as const satisfies readonly { id: string; label: string; categories: readonly SpendCategory[] }[];

function BrandBudget({ year, brand, budget, spentCents }: {
  year: number;
  brand: SpendBrand;
  budget: number | null;
  spentCents: number | null;
}) {
  const spent = spentCents === null ? null : spentCents / 100;
  const remaining = budget === null || spentCents === null ? null : Math.round(budget * 100) - spentCents;
  const usage = budget && spentCents !== null ? spentCents / budget : 0;
  const fill = Math.min(usage, 100);
  return <article className={styles.brandBudget} data-brand={brand.id}>
    <div className={styles.brandBudgetHeader}>
      <h3><span className={styles.meterSwatch} aria-hidden="true"/>{brand.label}</h3>
      <p className={styles.brandBudgetFigures}>
        {spent === null ? null : <strong>{money.format(spent)}</strong>}
        {budget === null ? (spent === null ? null : " spent") :
          <span>{spent === null ? "Budget " : " of "}{money.format(budget)}</span>}
      </p>
    </div>
    {spent === null ? <p className={styles.brandBudgetNote}>Spend is temporarily unavailable.</p> : null}
    {remaining !== null ? <>
      <div className={styles.meter} role="meter" aria-label={`${brand.label} budget used`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill}
        aria-valuetext={`${percent.format(usage)}% used`}>
        <span className={styles.meterSegment} style={{ width: `${fill}%` }} aria-hidden="true"/>
      </div>
      <div className={styles.meterLabels}>
        <strong>{percent.format(usage)}% used</strong>
        <span data-over={remaining < 0}>{money.format(Math.abs(remaining) / 100)} {remaining < 0 ? "over budget" : "remaining"}</span>
      </div>
    </> : null}
    <details className={styles.brandBudgetEdit}>
      <summary aria-label={`${budget === null ? "Set" : "Edit"} ${brand.label} budget`}>
        {budget === null ? "Set budget" : "Edit budget"}
      </summary>
      <BudgetForm year={year} brand={brand} budget={budget}/>
    </details>
  </article>;
}

export default async function SpendPage({ searchParams }: { searchParams: Promise<SpendParams> }) {
  const params = await searchParams;
  const today = todayInDublin();
  const year = parseSpendYear(params.year ?? "") ?? Number(today.slice(0, 4));
  const category = params.category && isSpendCategory(params.category) ? params.category : undefined;
  const edit = invoiceIdPattern.test(params.edit ?? "") ? params.edit : undefined;
  const page = /^\d{1,5}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const start = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  const invoiceFields = "id,invoice_date,supplier,reference,category,description,amount,attachment_name";
  const supabase = await createClient();
  const invoices = supabase.from("marketing_invoices").select(invoiceFields, { count: "exact" })
    .gte("invoice_date", start).lt("invoice_date", end);
  if (category) invoices.eq("category", category);

  const [budgetResult, brandBudgetResult, totalsResult, invoicesResult, editResult] = await Promise.all([
    supabase.from("marketing_annual_budgets").select("amount").eq("budget_year", year).maybeSingle(),
    supabase.from("marketing_brand_budgets").select("brand,amount").eq("budget_year", year),
    supabase.rpc("marketing_invoice_totals", { target_year: year }),
    invoices.order("invoice_date", { ascending: false }).order("id", { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1),
    edit ? supabase.from("marketing_invoices").select(invoiceFields).eq("id", edit)
      .gte("invoice_date", start).lt("invoice_date", end).maybeSingle() : null
  ]);
  const budget = budgetResult.data ? Number(budgetResult.data.amount) : null;
  const brandBudgets = new Map(((brandBudgetResult.data ?? []) as BrandBudgetRow[])
    .map(row => [row.brand, Number(row.amount)]));
  const categoryTotals = (totalsResult.data ?? []) as CategoryTotal[];
  const totals = new Map(categoryTotals.map(row => [row.category, row]));
  const budgetSegments = budgetGroups.map(({ id, label, categories }) => ({
    id,
    label,
    cents: categories.reduce((sum, category) => sum + Math.round(Number(totals.get(category)?.spent ?? 0) * 100), 0)
  }));
  const spent = budgetSegments.reduce((sum, segment) => sum + segment.cents, 0) / 100;
  const usage = budget ? spent / budget * 100 : 0;
  const isOver = budget !== null && spent > budget;
  const meterScale = Math.max(budget ?? 0, spent) * 100;
  const ledger = (invoicesResult.data ?? []) as Invoice[];
  const invoice = editResult?.data as Invoice | undefined;
  const categoryLabel = spendCategories.find(item => item.id === category)?.label;
  const pageCount = Math.max(1, Math.ceil((invoicesResult.count ?? 0) / pageSize));
  const selectedHref = `/dashboard/spend?year=${year}${category ? `&category=${category}` : ""}`;

  return <div className={styles.page}>
    <PageHeader title="Spend" description="Track marketing invoices against the annual budget." actions={
      <form className={styles.yearForm} method="get" action="/dashboard/spend">
        <label>Budget year <input name="year" type="number" min="2000" max="2100" defaultValue={year} required/></label>
        <button className={styles.secondaryButton}>View</button>
      </form>
    }/>

    <div className={styles.budgetLayout}>
      <section className={styles.budget} aria-labelledby="annual-budget">
      <div className={styles.budgetHeading}>
        <h2 id="annual-budget">{year} marketing budget</h2>
        {budgetResult.error || totalsResult.error
          ? <p role="status">The budget and invoice totals are temporarily unavailable.</p>
          : <p className={styles.budgetFigures}>
            <strong>{money.format(spent)}</strong><span>{budget === null ? "in invoices" : `of ${money.format(budget)}`}</span>
          </p>}
      </div>
      {!budgetResult.error && !totalsResult.error && budget !== null ? <>
        <div className={styles.meter} role="meter" aria-label="Annual marketing budget used"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(usage, 100)}
          aria-valuetext={`${percent.format(usage)}% used`}>
          {budgetSegments.filter(segment => segment.cents > 0).map(segment =>
            <span key={segment.id} className={styles.meterSegment} data-brand={segment.id}
              style={{ width: `${segment.cents / meterScale * 100}%` }}
              title={`${segment.label} · ${money.format(segment.cents / 100)}`} aria-hidden="true"/>
          )}
        </div>
        <div className={styles.meterLabels}>
          <strong>{percent.format(usage)}% used</strong>
          <span data-over={isOver}>{money.format(Math.abs(budget - spent))} {isOver ? "over budget" : "remaining"}</span>
        </div>
        <ul className={styles.meterLegend} aria-label="Marketing spend by brand">
          {budgetSegments.filter(segment => segment.id !== "general" || segment.cents > 0).map(segment =>
            <li key={segment.id} data-brand={segment.id}>
              <span className={styles.meterSwatch} aria-hidden="true"/>
              <span>{segment.label}</span>
              <strong>{money.format(segment.cents / 100)}</strong>
            </li>
          )}
        </ul>
      </> : null}
      {!budgetResult.error ? <BudgetForm key={year} year={year} budget={budget}/> : null}
      </section>

      <section className={styles.brandBudgets} aria-labelledby="brand-budgets">
        <h2 id="brand-budgets">Brand budgets</h2>
        {brandBudgetResult.error ? <p role="status">Brand budgets are temporarily unavailable.</p> :
          spendBrands.map(brand => <BrandBudget key={`${year}-${brand.id}`} year={year} brand={brand}
            budget={brandBudgets.get(brand.id) ?? null}
            spentCents={totalsResult.error ? null : budgetSegments.find(segment => segment.id === brand.id)?.cents ?? 0}/>)}
      </section>
    </div>

    <section aria-label="Marketing spend by category">
      <SectionHeader title="Spend by category" action={category ? <Link className={styles.textLink} href={`/dashboard/spend?year=${year}#invoices`}>Show all invoices</Link> : null}/>
      {totalsResult.error ? <p role="status">Category totals are temporarily unavailable.</p> : <div className={styles.categories}>
        {spendCategories.map(item => {
          const total = totals.get(item.id);
          const count = total?.invoice_count ?? 0;
          return <Link key={item.id} href={`/dashboard/spend?year=${year}&category=${item.id}#invoices`}
            className={styles.category} aria-current={category === item.id ? "true" : undefined}>
            <span>{item.label}</span>
            <strong>{money.format(Number(total?.spent ?? 0))}</strong>
            <small>{count} {count === 1 ? "entry" : "entries"}</small>
          </Link>;
        })}
      </div>}
    </section>

    <section id="invoices" className={styles.invoiceArea} aria-label="Marketing invoices">
      <SectionHeader title={invoice ? "Edit invoice" : "Add invoice"} action={
        edit ? <Link className={styles.textLink} href={`${selectedHref}#invoices`}>Back to invoices</Link> : null
      }/>
      {invoicesResult.error || editResult?.error
        ? <p role="status">Invoices are temporarily unavailable.</p>
        : edit && !invoice ? <p role="status">This invoice was not found for {year}.</p>
          : <InvoiceForm key={`${year}-${category ?? ""}-${edit ?? ""}`}
            year={year} today={today} category={category} invoice={invoice}/>}

      <SectionHeader title={categoryLabel ? `${categoryLabel} invoices` : "Invoice history"}/>
      {invoicesResult.error ? null : ledger.length ? <DataTable label="Marketing invoices">
        <thead><tr><th scope="col">Date</th><th scope="col">Supplier</th><th scope="col">Invoice</th>
          <th scope="col">Category</th><th scope="col">Amount</th><th scope="col">Action</th></tr></thead>
        <tbody>{ledger.map(row => <tr key={row.id}>
          <td>{dateLabel.format(new Date(row.invoice_date + "T00:00:00Z"))}</td>
          <td>{row.supplier}</td>
          <td>
            {row.reference}
            {row.description ? <small className={styles.description}>{row.description}</small> : null}
            {row.attachment_name ? <a className={`${styles.textLink} ${styles.attachmentLink}`}
              href={`/api/spend/invoices/${row.id}/attachment`}>Download {row.attachment_name}</a> : null}
          </td>
          <td>{spendCategories.find(item => item.id === row.category)?.label ?? row.category}</td>
          <td>{money.format(Number(row.amount))}</td>
          <td><Link className={styles.textLink} href={`${selectedHref}&page=${page}&edit=${row.id}#invoices`}
            aria-label={`Edit invoice ${row.reference}`}>Edit</Link></td>
        </tr>)}</tbody>
      </DataTable> : <p className={styles.empty}>{page > 1 ? "No invoices on this page." : "No invoices recorded for this selection."}</p>}
      {!invoicesResult.error && (pageCount > 1 || page > 1) ? <nav className={styles.pagination} aria-label="Invoice pages">
        {page > 1 ? <Link className={styles.textLink} href={`${selectedHref}&page=${Math.min(page - 1, pageCount)}#invoices`}>Previous</Link> : null}
        <span>Page {page} of {pageCount}</span>
        {page < pageCount ? <Link className={styles.textLink} href={`${selectedHref}&page=${page + 1}#invoices`}>Next</Link> : null}
      </nav> : null}
    </section>
  </div>;
}
