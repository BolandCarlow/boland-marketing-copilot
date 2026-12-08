import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DataTable, PageHeader, SectionHeader } from "../dashboard-ui";
import { BudgetForm, InvoiceForm } from "./spend-forms";
import { invoiceIdPattern, isSpendCategory, parseSpendYear, spendCategories, todayInDublin, type Invoice, type SpendCategory } from "./spend-data";
import styles from "./spend.module.css";

type SpendParams = { year?: string; category?: string; edit?: string; page?: string };
type CategoryTotal = { category: SpendCategory; spent: number; invoice_count: number };
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const percent = new Intl.NumberFormat("en-IE", { maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "UTC" });
const pageSize = 25;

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

  const [budgetResult, totalsResult, invoicesResult, editResult] = await Promise.all([
    supabase.from("marketing_annual_budgets").select("amount").eq("budget_year", year).maybeSingle(),
    supabase.rpc("marketing_invoice_totals", { target_year: year }),
    invoices.order("invoice_date", { ascending: false }).order("id", { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1),
    edit ? supabase.from("marketing_invoices").select(invoiceFields).eq("id", edit)
      .gte("invoice_date", start).lt("invoice_date", end).maybeSingle() : null
  ]);
  const budget = budgetResult.data ? Number(budgetResult.data.amount) : null;
  const categoryTotals = (totalsResult.data ?? []) as CategoryTotal[];
  const totals = new Map(categoryTotals.map(row => [row.category, row]));
  const spent = categoryTotals.reduce((cents, row) => cents + Math.round(Number(row.spent) * 100), 0) / 100;
  const usage = budget ? spent / budget * 100 : 0;
  const isOver = budget !== null && spent > budget;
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
        <progress className={styles.meter} value={Math.min(usage, 100)} max={100}
          aria-label="Annual marketing budget used" aria-valuetext={`${percent.format(usage)}% used`}
          data-over={isOver}/>
        <div className={styles.meterLabels}>
          <strong>{percent.format(usage)}% used</strong>
          <span>{money.format(Math.abs(budget - spent))} {isOver ? "over budget" : "remaining"}</span>
        </div>
      </> : null}
      {!budgetResult.error ? <BudgetForm key={year} year={year} budget={budget}/> : null}
    </section>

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
