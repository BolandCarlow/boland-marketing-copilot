"use server";

import { revalidatePath } from "next/cache";
import { KeywordImportError, maxKeywordFileBytes, readIrelandKeywords } from "@/lib/search-demand-keywords";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type UploadState = { status: "idle" | "error" | "success"; message: string };

export async function uploadKeywordReport(_previous: UploadState, formData: FormData): Promise<UploadState> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { status: "error", message: "Sign in to upload a keyword report." };

  const file = formData.get("keywordReport");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".csv") || !file.size || file.size > maxKeywordFileBytes) {
    return { status: "error", message: "Choose a Keyword Planner historical metrics CSV under 512 KB." };
  }

  try {
    const report = readIrelandKeywords(new Uint8Array(await file.arrayBuffer()));
    const admin = createAdminClient();
    const { error } = await admin.from("ireland_keyword_reports").upsert({
      ...report, checked_at: new Date().toISOString()
    }, { onConflict: "period_end,period_start" });
    if (error) return { status: "error", message: "The report could not be saved. Try uploading it again." };
    revalidatePath("/dashboard/market-intelligence/search-demand");
    return { status: "success", message: `Saved ${report.keywords.length} Irish keywords through ${report.period_end}.` };
  } catch (error) {
    return {
      status: "error", message: error instanceof KeywordImportError ? error.message : "The keyword report could not be uploaded."
    };
  }
}
