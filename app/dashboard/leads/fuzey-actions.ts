"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseFuzeyCounts, parseFuzeyLeadExport } from "./fuzey-data";

export type FuzeyActionState = { status: "idle" | "success" | "error"; message: string };
const failure = (message: string): FuzeyActionState => ({ status: "error", message });

export async function saveFuzeySnapshot(_previous: FuzeyActionState, form: FormData): Promise<FuzeyActionState> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return failure("Sign in to save Fuzey totals.");
  const start = String(form.get("period_start") ?? "");
  const end = String(form.get("period_end") ?? "");
  try {
    const sourceCounts = parseFuzeyCounts(start, end, String(form.get("source_counts") ?? ""));
    const { error } = await supabase.from("fuzey_lead_snapshots").upsert({
      period_end: end, period_start: start, source_counts: sourceCounts,
      captured_at: new Date().toISOString(), captured_by: user.id
    }, { onConflict: "period_end" });
    if (error) return failure("The Fuzey breakdown could not be saved.");
    revalidatePath("/dashboard/leads");
    const total = sourceCounts.reduce((sum, source) => sum + source.leads, 0);
    return { status: "success", message: `Saved ${total.toLocaleString("en-IE")} Fuzey leads for the 30 days ending ${end}.` };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The Fuzey breakdown could not be saved.");
  }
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
