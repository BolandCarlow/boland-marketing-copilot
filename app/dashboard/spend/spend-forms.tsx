"use client";

import { useActionState } from "react";
import { saveAnnualBudget, saveMarketingInvoice, type SpendFormState } from "./spend-actions";
import { maxInvoiceAttachmentBytes, spendCategories, type Invoice, type SpendBrand, type SpendCategory } from "./spend-data";
import styles from "./spend.module.css";

const initialState: SpendFormState = { status: "idle", message: "" };

function FormMessage({ state }: { state: SpendFormState }) {
  return state.message ? <p className={styles.formMessage} data-error={state.status === "error"}
    role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null;
}

export function BudgetForm({ year, budget, brand }: { year: number; budget: number | null; brand?: SpendBrand }) {
  const [state, action, pending] = useActionState(saveAnnualBudget, initialState);
  return <form className={styles.budgetForm} action={action}>
    <input type="hidden" name="year" value={year}/>
    {brand ? <input type="hidden" name="brand" value={brand.id}/> : null}
    <label>{brand ? `${brand.label} budget (€)` : "Annual budget (€)"}
      <input name="amount" type="number" step="0.01" min="0.01" max="9999999999.99" required
        key={state.fields?.amount ?? budget} defaultValue={state.fields?.amount ?? budget ?? ""}/>
    </label>
    <button className={styles.secondaryButton} disabled={pending} aria-label={brand ? `Save ${brand.label} budget` : undefined}>
      {pending ? "Saving…" : "Save budget"}
    </button>
    <FormMessage state={state}/>
  </form>;
}

export function InvoiceForm({ year, today, category, invoice }: {
  year: number;
  today: string;
  category?: SpendCategory;
  invoice?: Invoice;
}) {
  const [state, action, pending] = useActionState(saveMarketingInvoice, initialState);
  const data = state.fields;
  return <form className={styles.invoiceForm} action={action}>
    <input type="hidden" name="year" value={year}/>
    {invoice ? <input type="hidden" name="invoice_id" value={invoice.id}/> : null}
    <div className={styles.formGrid} key={JSON.stringify(data) ?? invoice?.id}>
      <label>Invoice date
        <input type="date" name="invoice_date" min={`${year}-01-01`} max={`${year}-12-31`}
          defaultValue={data?.invoice_date ?? invoice?.invoice_date ?? (today.startsWith(String(year)) ? today : "")} required/>
      </label>
      <label>Supplier <input name="supplier" maxLength={120} defaultValue={data?.supplier ?? invoice?.supplier} required/></label>
      <label>Invoice number <input name="reference" maxLength={80} defaultValue={data?.reference ?? invoice?.reference} required/></label>
      <label>Category
        <select name="category" defaultValue={data?.category ?? invoice?.category ?? category ?? ""} required>
          <option value="" disabled>Choose a category</option>
          {spendCategories.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label>Amount (€)
        <input name="amount" type="number" step="0.01" min="0.01" max="9999999999.99"
          defaultValue={data?.amount ?? invoice?.amount} required/>
      </label>
      <label>Description (optional)
        <input name="description" maxLength={240} defaultValue={data?.description ?? invoice?.description ?? ""}/>
      </label>
    </div>
    <div className={styles.attachmentField}>
      <label>{invoice?.attachment_name ? "Replace invoice attachment (optional)" : "Invoice attachment (optional)"}
        <input type="file" name="attachment" accept=".pdf,.png,application/pdf,image/png"
          aria-describedby="invoice-attachment-help"
          onChange={event => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.setCustomValidity(file && file.size > maxInvoiceAttachmentBytes ? "Choose a PDF or PNG up to 4 MB." : "");
            if (!input.validity.valid) input.reportValidity();
          }}/>
      </label>
      <small id="invoice-attachment-help">PDF or PNG up to 4 MB.</small>
      {invoice?.attachment_name ? <a className={styles.textLink} href={`/api/spend/invoices/${invoice.id}/attachment`}>
        Download {invoice.attachment_name}
      </a> : null}
    </div>
    <div className={styles.formActions}>
      <button className={styles.primaryButton} disabled={pending}>{pending ? "Saving…" : invoice ? "Save changes" : "Add invoice"}</button>
      <FormMessage state={state}/>
    </div>
  </form>;
}
