"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { inspectInvoiceAttachment, invoiceAttachmentBucket, invoiceIdPattern, isSpendCategory, parseEuroAmount, parseSpendYear, spendBrands, validInvoiceDate } from "./spend-data";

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
  const brandId = String(data.get("brand") ?? "");
  const brand = spendBrands.find(item => item.id === brandId);
  if (brandId && !brand) return formError("Choose a valid brand budget.", fields);

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return formError("Sign in to save the marketing budget.", fields);

  const budgetValues = {
    budget_year: year, amount, updated_at: new Date().toISOString()
  };
  const { error } = brand
    ? await supabase.from("marketing_brand_budgets").upsert({ ...budgetValues, brand: brand.id })
    : await supabase.from("marketing_annual_budgets").upsert(budgetValues);
  const label = brand ? brand.label + " budget" : "marketing budget";
  if (error) return formError(`The ${label} could not be saved.`, fields);
  revalidatePath("/dashboard/spend");
  return { status: "success", message: `${year} ${label} saved.` };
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
  if (id && !invoiceIdPattern.test(id)) {
    return formError("Open the invoice again before making changes.", fields);
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return formError("Sign in to save the invoice.", fields);

  const query = supabase.from("marketing_invoices");
  const documents = supabase.storage.from(invoiceAttachmentBucket);
  const targetId = id || crypto.randomUUID();
  const file = data.get("attachment");
  let currentPath: string | null = null;
  let attachment: { attachment_path: string; attachment_name: string } | undefined;
  if (file instanceof File && (file.name || file.size)) {
    let document;
    try {
      document = await inspectInvoiceAttachment(file);
    } catch (error) {
      return formError(error instanceof Error ? error.message : "The attachment could not be read.", fields);
    }

    if (id) {
      const { data: current, error } = await query.select("attachment_path").eq("id", targetId).maybeSingle();
      if (error || !current) return formError("Open the invoice again before replacing its attachment.", fields);
      currentPath = current.attachment_path;
    }

    const path = `${user.id}/${targetId}/${crypto.randomUUID()}.${document.extension}`;
    const upload = new Blob([file], { type: document.mime });
    const { error } = await documents.upload(path, upload, { contentType: document.mime, upsert: false });
    if (error) return formError("The attachment could not be uploaded. Choose it again and retry.", fields);
    attachment = { attachment_path: path, attachment_name: document.name };
  }

  const invoice = { ...fields, amount, description: fields.description || null, updated_at: new Date().toISOString(), ...attachment };
  let operation = id ? query.update(invoice).eq("id", targetId) : query.insert({ id: targetId, ...invoice });
  if (id && attachment) {
    operation = currentPath ? operation.eq("attachment_path", currentPath) : operation.is("attachment_path", null);
  }
  const { data: saved, error } = await operation.select("id").maybeSingle();
  if (error || !saved) {
    // Keep the new object if a transport failure leaves the database outcome unknown.
    if (attachment && (!error || /^2[23]\d{3}$/.test(error.code))) {
      await documents.remove([attachment.attachment_path]);
    }
    if (error?.code === "23505") {
      return formError("This supplier and invoice number already exist in that category. Open the existing entry to edit it.", fields);
    }
    if (id && attachment && !error) {
      return formError("The invoice attachment changed while you were editing. Reopen the invoice and try again.", fields);
    }
    return formError("The invoice could not be saved.", fields);
  }
  if (currentPath?.startsWith(`${user.id}/`)) await documents.remove([currentPath]);
  revalidatePath("/dashboard/spend");
  const message = id ? "Invoice updated" : "Invoice added";
  return { status: "success", message: attachment ? message + " with attachment." : message + "." };
}
