export const marketplaces = ["DoneDeal", "Carzone", "CarsIreland"] as const;
export type Marketplace = (typeof marketplaces)[number];
export type Condition = "New" | "Used" | "Demo";

type Vehicle = {
  make: string;
  model: string;
  year: number | null;
  trim: string;
  condition: Condition | null;
  fuel: string;
  transmission: string;
  body: string;
  kilometres: number | null;
  askingPrice: number | null;
  features: string[];
};

export type StockVehicle = Vehicle & {
  key: string;
  stockNumber: string;
  registration: string;
  vin: string;
  receivedOn: string | null;
  firstSeenOn: string;
  carzone?: { adId: string; reportDate: string; listedOn: string | null; marketPrice: number | null };
};

export type MarketListing = Vehicle & {
  source: Marketplace;
  url: string;
  dealer: string;
  vehicleId: string;
  askingPrice: number;
};

export type MarketCoverage = {
  source: Marketplace;
  state: "current" | "not-connected" | "unavailable";
  listings: number;
};

export type StockInsight = {
  key: string;
  label: string;
  reasons: string[];
  action: string;
  age: number;
  median: number | null;
  matchCount: number;
  examples: Pick<MarketListing, "source" | "url" | "dealer" | "askingPrice" | "year" | "kilometres" | "trim">[];
};

export const ageingThreshold = 60;
export const maxStockRows = 2000;
const dayMs = 86_400_000;
const dublinDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Dublin", year: "numeric", month: "2-digit", day: "2-digit" });
export const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

export function stockDate(now = new Date()) {
  return dublinDate.format(now);
}

export function ageInDays(date: string, today: string) {
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / dayMs));
}

export function stockAge(vehicle: Pick<StockVehicle, "receivedOn" | "carzone" | "firstSeenOn">, today: string) {
  if (vehicle.receivedOn) return { days: ageInDays(vehicle.receivedOn, today), label: "in stock" };
  if (vehicle.carzone?.listedOn) return { days: ageInDays(vehicle.carzone.listedOn, vehicle.carzone.reportDate), label: "advertised" };
  return { days: ageInDays(vehicle.firstSeenOn, today), label: "tracked" };
}

export function dateBefore(today: string, days: number) {
  return new Date(Date.parse(today) - days * dayMs).toISOString().slice(0, 10);
}

export function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function fuelKey(value: string) {
  const key = normalize(value);
  if (/phev|plugin/.test(key)) return "phev";
  if (/mildhybrid|mhev/.test(key)) return "mhev";
  if (/hybrid|^hev$/.test(key)) return "hybrid";
  if (/electric|^ev$|^bev$/.test(key)) return "electric";
  if (/diesel/.test(key)) return "diesel";
  if (/petrol|gasoline/.test(key)) return "petrol";
  return key;
}

export function transmissionKey(value: string) {
  const key = normalize(value);
  if (/automatic|^auto$|dsg|cvt|tiptronic|dct/.test(key)) return "automatic";
  return /manual/.test(key) ? "manual" : key;
}

export function modelKey(make: string, model: string) {
  return normalize(make) + "/" + normalize(model);
}

export function vehicleName(vehicle: Pick<Vehicle, "make" | "model" | "year">) {
  return [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ");
}
