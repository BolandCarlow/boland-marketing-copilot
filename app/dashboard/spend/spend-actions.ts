"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSpendCategory, parseEuroAmount, parseSpendYear, validInvoiceDate } from "./spend-data";

export type SpendFormState = {
  status: "idle" | "success" | "error";
  message: string;
  fields?: Record<string, string>;
};

function formError(message: string, fields: Record<string, string>): SpendFormState {
  return { status: "error", message, fields };
}

export async function saveAnnualBudget(_previous: SpendFormState, data: FormData): Promise<SpendFormState> {
  const fields = { amount: String(data.get("amount") ?? "").trim() };
  const year = parseSpendYear(String(data.get("year") ?? ""));
  const amount = parseEuroAmount(fields.amount);
  if (!year || !amount) return formError("Enter a budget greater than zero for the selected year.", fields);

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return formError("Sign in to save the marketing budget.", fields);

  const { error } = await supabase.from("marketing_annual_budgets").upsert({
    budget_year: year, amount, updated_at: new Date().toISOString()
  });
  if (error) return formError("The marketing budget could not be saved.", fields);
  revalidatePath("/dashboard/spend");
  return { status: "success", message: `${year} marketing budget saved.` };
}

export async function saveMarketingInvoice(_previous: SpendFormState, data: FormData): Promise<SpendFormState> {
  const fields = Object.fromEntries(
    ["invoice_date", "supplier", "reference", "category", "description", "amount"]
      .map(key => [key, String(data.get(key) ?? "").trim()])
  );
  const id = String(data.get("invoice_id") ?? "");
  const year = parseSpendYear(String(data.get("year") ?? ""));
  const amount = parseEuroAmount(fields.amount);
  if (!year || !validInvoiceDate(fields.invoice_date, year)) return formError("Choose an invoice date in the selected year.", fields);
  if (!fields.supplier || fields.supplier.length > 120 || !fields.reference || fields.reference.length > 80) {
    return formError("Enter a supplier and invoice number.", fields);
  }
  if (!isSpendCategory(fields.category) || !amount || fields.description.length > 240) {
    return formError("Choose a category and enter an amount greater than zero.", fields);
  }
  if (id && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    return formError("Open the invoice again before making changes.", fields);
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return formError("Sign in to save the invoice.", fields);

  const invoice = { ...fields, amount, description: fields.description || null, updated_at: new Date().toISOString() };
  const query = supabase.from("marketing_invoices");
  const operation = id ? query.update(invoice).eq("id", id) : query.insert(invoice);
  const { data: saved, error } = await operation.select("id").maybeSingle();
  if (error?.code === "23505") return formError("This supplier and invoice number already exist in that category. Open the existing entry to edit it.", fields);
  if (error || !saved) return formError("The invoice could not be saved.", fields);
  revalidatePath("/dashboard/spend");
  return { status: "success", message: id ? "Invoice updated." : "Invoice added." };
}
