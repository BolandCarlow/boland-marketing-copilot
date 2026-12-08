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
export type Invoice = {
  id: string;
  invoice_date: string;
  supplier: string;
  reference: string;
  category: SpendCategory;
  description: string | null;
  amount: number;
};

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
