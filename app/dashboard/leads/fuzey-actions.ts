"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fuzeyEnquiryKinds, parseFuzeyLeadExport, parseOpenFuzeyEnquiries, type FuzeyEnquiryKind } from "./fuzey-data";

export type FuzeyActionState = { status: "idle" | "success" | "error"; message: string };
const failure = (message: string): FuzeyActionState => ({ status: "error", message });

export async function classifyFuzeyEnquiry(_previous: FuzeyActionState, form: FormData): Promise<FuzeyActionState> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return failure("Sign in to review Fuzey enquiries.");
  const id = String(form.get("enquiry_id") ?? "");
  const kind = String(form.get("enquiry_kind") ?? "") as FuzeyEnquiryKind;
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) || !fuzeyEnquiryKinds.includes(kind)) {
    return failure("Select an enquiry and a classification.");
  }
  const { data, error } = await supabase.from("leads").update({ fuzey_enquiry_kind: kind })
    .eq("id", id).eq("import_provider", "fuzey").select("id").maybeSingle();
  if (error || !data) return failure("The Fuzey classification could not be saved.");
  revalidatePath("/dashboard/leads");
  revalidatePath("/dashboard");
  return { status: "success", message: "Fuzey classification saved." };
}

export async function importFuzeyEnquiries(_previous: FuzeyActionState, form: FormData): Promise<FuzeyActionState> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return failure("Sign in to import Fuzey enquiries.");
  const file = form.get("fuzey_csv");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".csv") || !file.size || file.size > 500_000) {
    return failure("Choose a Fuzey CSV export smaller than 500 KB.");
  }
  try {
    const leads = parseFuzeyLeadExport(await file.text());
    const { data, error } = await supabase.rpc("ingest_fuzey_leads", { enquiries: leads });
    if (error || typeof data !== "number") return failure("The Fuzey enquiries could not be saved.");
    revalidatePath("/dashboard/leads");
    revalidatePath("/dashboard");
    return { status: "success", message: `Processed ${leads.length} Fuzey enquiries. ${data} added or enriched, ${leads.length - data} already up to date.` };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The Fuzey enquiries could not be imported.");
  }
}

export async function recordOpenFuzeyEnquiries(_previous: FuzeyActionState, form: FormData): Promise<FuzeyActionState> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return failure("Sign in to record vehicle enquiries.");
  const value = String(form.get("open_enquiries") ?? "");
  if (value.length > 150_000) return failure("Record at most 500 enquiries in a batch.");
  try {
    const entries = parseOpenFuzeyEnquiries(value);
    const { data, error } = await supabase.rpc("record_fuzey_vehicle_enquiries", { enquiries: entries });
    if (error || !data) return failure("The Open inbox enquiries could not be saved.");
    revalidatePath("/dashboard/leads");
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: `${data.added} added, ${data.classified} existing entries counted, ${data.unchanged} already counted and ${data.service} service entries excluded.`
    };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The Open inbox enquiries could not be saved.");
  }
}
