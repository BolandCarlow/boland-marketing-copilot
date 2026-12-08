import { createClient } from "@/lib/supabase/server";
import { invoiceAttachmentBucket, invoiceIdPattern, maxInvoiceAttachmentBytes } from "@/app/dashboard/spend/spend-data";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function documentUnavailable() {
  return new Response("Invoice attachment unavailable.", { status: 404, headers: privateHeaders });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!invoiceIdPattern.test(id)) return documentUnavailable();

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return documentUnavailable();

  const { data: invoice, error } = await supabase.from("marketing_invoices")
    .select("attachment_path,attachment_name").eq("id", id).maybeSingle();
  if (error || !invoice?.attachment_path || !invoice.attachment_name) return documentUnavailable();

  const { data: file, error: downloadError } = await supabase.storage
    .from(invoiceAttachmentBucket).download(invoice.attachment_path);
  if (downloadError || !file || file.size > maxInvoiceAttachmentBytes) return documentUnavailable();

  const extension = invoice.attachment_path.endsWith(".pdf") ? "pdf" : "png";
  const filename = encodeURIComponent(invoice.attachment_name.toWellFormed())
    .replace(/['()*]/g, character => "%" + character.charCodeAt(0).toString(16).toUpperCase());
  return new Response(file, {
    headers: {
      ...privateHeaders,
      "Content-Type": extension === "pdf" ? "application/pdf" : "image/png",
      "Content-Disposition": `attachment; filename="invoice.${extension}"; filename*=UTF-8''${filename}`
    }
  });
}
