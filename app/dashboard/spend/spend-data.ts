export const spendCategories = [
  { id: "new-skoda", label: "New Škoda" },
  { id: "used-skoda", label: "Used Škoda" },
  { id: "new-volvo", label: "New Volvo" },
  { id: "used-volvo", label: "Used Volvo" },
  { id: "new-peugeot", label: "New Peugeot" },
  { id: "used-peugeot", label: "Used Peugeot" },
  { id: "new-mazda", label: "New Mazda" },
  { id: "used-mazda", label: "Used Mazda" },
  { id: "general", label: "General marketing" }
] as const;

export type SpendCategory = (typeof spendCategories)[number]["id"];

export const spendBrands = [
  { id: "skoda", label: "Škoda", categories: ["new-skoda", "used-skoda"] },
  { id: "volvo", label: "Volvo", categories: ["new-volvo", "used-volvo"] },
  { id: "peugeot", label: "Peugeot", categories: ["new-peugeot", "used-peugeot"] },
  { id: "mazda", label: "Mazda", categories: ["new-mazda", "used-mazda"] }
] as const satisfies readonly { id: string; label: string; categories: readonly SpendCategory[] }[];

export type SpendBrand = (typeof spendBrands)[number];

export type Invoice = {
  id: string;
  invoice_date: string;
  supplier: string;
  reference: string;
  category: SpendCategory;
  description: string | null;
  amount: number;
  attachment_name: string | null;
};

export const invoiceAttachmentBucket = "marketing-invoice-documents";
export const maxInvoiceAttachmentBytes = 4 * 1024 * 1024;
export const invoiceIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

const invoiceFileTypes = {
  pdf: { mime: "application/pdf", signature: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  png: { mime: "image/png", signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }
} as const;

export async function inspectInvoiceAttachment(file: File) {
  if (!file.size || file.size > maxInvoiceAttachmentBytes) {
    throw new Error("Choose a PDF or PNG up to 4 MB.");
  }
  const name = (file.name.split(/[\\/]/).at(-1) ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim();
  const extension = name.match(/\.(pdf|png)$/i)?.[1].toLowerCase();
  if (name.length < 5 || name.length > 180 || (extension !== "pdf" && extension !== "png")) {
    throw new Error("Choose a PDF or PNG with a filename up to 180 characters.");
  }
  const type = invoiceFileTypes[extension];
  const header = new Uint8Array(await file.slice(0, type.signature.length).arrayBuffer());
  if (!type.signature.every((byte, index) => byte === header[index])) {
    throw new Error("The document does not match its PDF or PNG extension.");
  }
  return { name, extension, mime: type.mime };
}

const dublinDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Dublin", year: "numeric", month: "2-digit", day: "2-digit"
});

export function todayInDublin() {
  return dublinDate.format(new Date());
}

export function parseSpendYear(value: string) {
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= 2000 && year <= 2100 ? year : null;
}

export function validInvoiceDate(value: string, year: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) !== year) return false;
  const instant = new Date(value + "T00:00:00Z");
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

export function parseEuroAmount(value: string) {
  const amount = value.trim().replace(",", ".");
  return /^\d{1,10}(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0 ? amount : null;
}

export function isSpendCategory(value: string): value is SpendCategory {
  return spendCategories.some(category => category.id === value);
}
