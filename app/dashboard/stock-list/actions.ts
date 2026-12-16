"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { modelKey, stockDate } from "@/lib/stock/model";
import { refreshStockInsights, type StockInventory } from "@/lib/stock/store";
import { readStockWorkbook, StockImportError } from "@/lib/stock/workbook";

type FormState = { status: "idle" | "error" | "success"; message: string };
const path = "/dashboard/stock-list";
const errorState = (message: string): FormState => ({ status: "error", message });

async function signedIn() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return Boolean(user && !error);
}

export async function uploadStockWorkbook(_previous: FormState, formData: FormData): Promise<FormState> {
  if (!await signedIn()) return errorState("Sign in to upload stock.");
  const file = formData.get("stockWorkbook");
  if (!(file instanceof File)) return errorState("Choose a CSV or Excel .xlsx stock file.");
  const today = stockDate();
  try {
    const { vehicles, skipped, otherDealers, olderRows } = await readStockWorkbook(file, today);
    const admin = createAdminClient();
    const table = admin.from("stock_list_inventory");
    const { data: current, error: readError } = await table.select("revision, vehicles, uploaded_at")
      .eq("id", 1).maybeSingle<StockInventory>();
    if (readError) throw readError;
    if ((current?.revision ?? "") !== formData.get("revision")) {
      return errorState("Someone updated the stock list. Reload the page before uploading your workbook.");
    }

    const previous = new Map(current?.vehicles.map(vehicle => [vehicle.key, vehicle]));
    for (const vehicle of vehicles) {
      const old = previous.get(vehicle.key);
      if (!old || modelKey(old.make, old.model) !== modelKey(vehicle.make, vehicle.model) ||
        (old.year && vehicle.year && old.year !== vehicle.year)) continue;
      vehicle.firstSeenOn = old.firstSeenOn;
      vehicle.receivedOn ??= old.receivedOn;
    }

    const revision = crypto.randomUUID();
    const snapshot = { vehicles, revision, uploaded_at: new Date().toISOString() };
    const write = current ? table.update(snapshot).eq("id", 1).eq("revision", current.revision)
      : table.insert({ id: 1, ...snapshot });
    const { data: saved, error: saveError } = await write.select("revision").maybeSingle();
    if (saveError?.code === "23505" || (!saveError && !saved)) {
      return errorState("Someone updated the stock list. Reload the page before uploading your workbook.");
    }
    if (saveError) throw saveError;

    revalidatePath(path);
    const message = [
      `${vehicles.length} vehicles uploaded.`,
      otherDealers ? `${otherDealers} rows for other dealerships excluded.` : "",
      olderRows ? `${olderRows} rows outside the latest report date excluded.` : "",
      skipped ? `${skipped} unavailable rows skipped.` : ""
    ].filter(Boolean).join(" ");
    return { status: "success", message };
  } catch (error) {
    if (error instanceof StockImportError) return errorState(error.message);
    return errorState("The workbook could not be saved. The existing list is still available.");
  }
}

export async function refreshStockReport(): Promise<FormState> {
  if (!await signedIn()) return errorState("Sign in to refresh insights.");
  try {
    const result = await refreshStockInsights();
    revalidatePath(path);
    if (result.status === "no-stock") return errorState("Upload a stock workbook first.");
    if (result.status === "market-unavailable") return errorState("The feed could not be refreshed. The most recent comparison is still shown.");
    return { status: "success", message: result.status === "current" ? "Today’s insights are up to date." : "Stock marketing insights refreshed." };
  } catch {
    return errorState("The report could not be refreshed. Try again shortly.");
  }
}
