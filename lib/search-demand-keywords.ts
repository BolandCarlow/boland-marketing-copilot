import { parseCsv } from "./csv";
import { fuelKey, normalize, type StockVehicle } from "./stock/model";

export type KeywordMetric = {
  keyword: string;
  average: number | null;
  latest: number | null;
  threeMonthChange: number | null;
  yearChange: number | null;
};

export type KeywordReport = {
  period_start: string;
  period_end: string;
  keywords: KeywordMetric[];
};

export const maxKeywordFileBytes = 512 * 1024;
export const maxKeywordRows = 500;
const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export class KeywordImportError extends Error {}

function reportDate(value: string) {
  const match = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(value);
  if (!match) return null;
  const month = monthNames.findIndex(name => name === match[2].toLowerCase() || name.slice(0, 3) === match[2].toLowerCase());
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (month < 0 || day < 1 || year < 2004) return null;
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCMonth() === month ? date.toISOString().slice(0, 10) : null;
}

function measurement(value: string | undefined, percent = false) {
  const cleaned = value?.replace(/,/g, "").trim();
  if (!cleaned || !(percent ? /^[+-]?\d+(?:\.\d+)?%$/ : /^\d+(?:\.\d+)?$/).test(cleaned)) return null;
  const number = Number(cleaned.replace(/%$/, ""));
  return Number.isFinite(number) ? number : null;
}

export function readIrelandKeywords(bytes: Uint8Array): KeywordReport {
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le"
    : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
  const text = new TextDecoder(encoding).decode(bytes);
  const delimiter = /^\s*Keyword\t/im.test(text) ? "\t" : ",";
  let rows: string[][];
  try {
    rows = parseCsv(text, false, delimiter);
  } catch {
    throw new KeywordImportError("The export could not be read. Download the historical metrics CSV again.");
  }

  const headerRow = rows.findIndex(row => row.some(cell => /^keyword$/i.test(cell)) && row.some(cell => /^avg\. monthly searches$/i.test(cell)));
  if (headerRow < 1) throw new KeywordImportError("Choose a Google Keyword Planner historical metrics CSV.");
  const header = rows[headerRow];
  const index = (name: string) => header.findIndex(cell => cell.toLowerCase() === name.toLowerCase());
  const period = rows[headerRow - 1][0].split(/\s+[-–—]\s+/);
  const start = reportDate(period[0]);
  const end = reportDate(period[1] ?? "");
  const latestColumn = header.findIndex(cell => cell.startsWith("Searches: ") && reportDate(`1 ${cell.slice(10)}`) === end?.slice(0, 7) + "-01");
  if (!start || !end || start > end || latestColumn < 0) {
    throw new KeywordImportError("The report needs a date range and a searches column for its last month.");
  }

  const keywordColumn = index("Keyword");
  const segmentColumn = index("Segmentation");
  const averageColumn = index("Avg. monthly searches");
  const changeColumn = index("Three month change");
  const yearColumn = index("YoY change");
  const data = rows.slice(headerRow + 1);
  const locations = new Set(data.filter(row => !row[keywordColumn] && row[segmentColumn]).map(row => normalize(row[segmentColumn])));
  locations.delete("all");
  if (locations.size !== 1 || !locations.has("ireland")) {
    throw new KeywordImportError("Set Ireland as the only location in Keyword Planner, then export the plan’s historical metrics.");
  }

  const keywords = new Map<string, KeywordMetric>();
  for (const row of data) {
    const keyword = row[keywordColumn]?.trim();
    if (!keyword || keyword.length > 120 || row[segmentColumn]) continue;
    const key = normalize(keyword);
    if (!key || keywords.has(key)) continue;
    keywords.set(key, {
      keyword,
      average: measurement(row[averageColumn]),
      latest: measurement(row[latestColumn]),
      threeMonthChange: measurement(row[changeColumn], true),
      yearChange: measurement(row[yearColumn], true)
    });
  }
  if (keywords.size > maxKeywordRows) throw new KeywordImportError(`Keep the report to ${maxKeywordRows} keywords or fewer.`);
  if (![...keywords.values()].some(metric => (metric.average ?? 0) > 0)) {
    throw new KeywordImportError("The export has no measured keyword volumes.");
  }
  return { period_start: start, period_end: end, keywords: [...keywords.values()] };
}

function compareInterest(first: KeywordMetric, second: KeywordMetric) {
  return (second.latest ?? -1) - (first.latest ?? -1)
    || (second.average ?? -1) - (first.average ?? -1)
    || first.keyword.localeCompare(second.keyword, "en-IE");
}

const modelTerms = [
  ["Škoda Kodiaq", "skoda", "kodiaq"],
  ["Škoda Octavia", "skoda", "octavia"],
  ["Škoda Enyaq", "skoda", "enyaq"],
  ["Škoda Elroq", "skoda", "elroq"],
  ["Škoda Fabia", "skoda", "fabia"],
  ["Škoda Kamiq", "skoda", "kamiq"],
  ["Peugeot 5008", "peugeot", "5008"],
  ["Peugeot 208", "peugeot", "208"],
  ["Peugeot 2008", "peugeot", "2008"],
  ["Peugeot E-3008", "peugeot", "e3008"],
  ["Peugeot E-2008", "peugeot", "e2008"],
  ["Volvo XC90", "volvo", "xc90"],
  ["Volvo XC60", "volvo", "xc60"],
  ["Volvo XC40", "volvo", "xc40"],
  ["Volvo EX30", "volvo", "ex30"],
  ["Mazda CX-5", "mazda", "cx5"],
  ["Mazda CX-30", "mazda", "cx30"],
  ["Mazda CX-6e", "mazda", "cx6e"],
  ["Mazda2", "mazda", "2"],
  ["Toyota Corolla", "toyota", "corolla"],
  ["Toyota Yaris", "toyota", "yaris"],
  ["Toyota RAV4 Hybrid", "toyota", "rav4hybrid"],
  ["Volkswagen Polo", "volkswagen", "polo"],
  ["Volkswagen Golf", "volkswagen", "golf"],
  ["Volkswagen ID.4", "volkswagen", "id4"],
  ["Hyundai Kona Electric", "hyundai", "konaelectric"],
  ["Tesla Model Y", "tesla", "modely"]
] as const;

function modelMatches(car: StockVehicle, make: string, model: string) {
  if (normalize(car.make) !== make) return false;
  const actual = normalize(car.model);
  const fuel = fuelKey(car.fuel);
  if (actual === model || actual === make + model) return true;
  if (["e3008", "e2008"].includes(model)) return actual === model.slice(1) && fuel === "electric";
  if (model === "rav4hybrid") return actual === "rav4" && fuel === "hybrid";
  if (model === "konaelectric") return actual === "kona" && fuel === "electric";
  return false;
}

type Theme = {
  title: string;
  terms: string[];
  models: string[];
  action: string;
  filter?: (car: StockVehicle) => boolean;
};

const under30k = (car: StockVehicle) => car.condition === "Used" && car.askingPrice !== null && car.askingPrice > 0 && car.askingPrice < 30_000;
const electric = (car: StockVehicle) => fuelKey(car.fuel) === "electric";
const hybrid = (car: StockVehicle) => ["hybrid", "phev", "mhev"].includes(fuelKey(car.fuel));
const themes: Theme[] = [
  {
    title: "Used cars in Carlow",
    terms: ["used cars ireland", "used cars", "second hand cars", "cars for sale carlow", "used cars carlow"],
    models: ["volkswagengolf", "toyotacorolla", "skodaoctavia"], filter: car => car.condition === "Used",
    action: "Build a Carlow used-stock page with live cash prices, mileage and test-drive links. Feature models you can show this week."
  },
  {
    title: "Electric SUVs and used EVs",
    terms: ["electric cars", "electric cars ireland", "used electric cars", "electric suv", "used electric cars under 30000"],
    models: ["skodaenyaq", "skodaelroq", "volvoex30", "peugeote3008", "mazdacx6e", "volkswagenid4", "hyundaikonaelectric"], filter: electric,
    action: "Lead with used-EV prices, charging and real-world range. Use battery-health and warranty details where confirmed."
  },
  {
    title: "Seven-seaters and diesel SUVs",
    terms: ["7 seater cars", "7 seater suv", "used 7 seater cars", "7 seater electric car", "diesel 7 seater", "7 seater suv diesel"],
    models: ["skodakodiaq", "peugeot5008", "volvoxc90"],
    action: "Lead with the broader seven-seater search. Show the third row and confirm seven seats, fuel and gearbox before using diesel-specific copy."
  },
  {
    title: "First cars and small automatics",
    terms: ["first car", "small automatic cars", "starter cars", "best first car ireland", "automatic first car", "cheap first cars"],
    models: ["skodafabia", "peugeot208", "mazda2", "volkswagenpolo", "toyotayaris"], filter: car => car.condition === "Used",
    action: "Make a first-car shortlist with clear prices and a filter for automatics. Show whether each car is manual or automatic in the ad."
  },
  {
    title: "Used cars under €30,000",
    terms: ["cars under 30000", "used cars under 30000", "cars under 20000", "cars under 10000", "used automatic cars"],
    models: [], filter: under30k,
    action: "Use the €30,000 price point on stock pages and ad copy. Target broader used-car searches when the exact price phrase has low volume."
  },
  {
    title: "Hybrids and plug-in SUVs",
    terms: ["hybrid cars", "used hybrid cars", "hybrid suv", "plug in hybrid suv", "toyota rav4 hybrid", "toyota corolla hybrid"],
    models: ["toyotarav4hybrid", "toyotacorolla", "volvoxc60", "volvoxc40"], filter: hybrid,
    action: "Explain hybrid versus plug-in charging and show the vehicle’s exact powertrain. Use a short comparison linked to available stock."
  }
];

export function buildKeywordTargets(keywords: KeywordMetric[], stock: StockVehicle[]) {
  const ranked = [...keywords].sort(compareInterest);
  const byTerm = new Map(ranked.map(row => [normalize(row.keyword), row]));
  const models = modelTerms.flatMap(([label, make, model]) => {
    const id = make + model;
    const metric = byTerm.get(id);
    if (!metric?.average) return [];
    return [{ id, label, metric, vehicles: stock.filter(car => modelMatches(car, make, model)) }];
  }).sort((a, b) => compareInterest(a.metric, b.metric));
  const localBrands = ["skoda", "peugeot", "volvo", "mazda"];
  const stockTargets = models.filter(model => model.vehicles.length || localBrands.some(brand => model.id.startsWith(brand)));
  const shortlist = stockTargets.slice(0, 8);
  const growth = stockTargets.filter(model => (model.metric.latest ?? 0) >= 100 && (model.metric.threeMonthChange ?? 0) > 0)
    .sort((a, b) => (b.metric.threeMonthChange ?? 0) - (a.metric.threeMonthChange ?? 0))[0];
  if (growth && !shortlist.includes(growth)) shortlist.push(growth);

  const recommendations = themes.map(theme => {
    const keywords = theme.terms.flatMap(term => byTerm.get(normalize(term)) ?? []).sort(compareInterest);
    const eligible = theme.models.length ? models.filter(model => theme.models.includes(model.id)) : models;
    const modelTargets = eligible.flatMap(model => {
      const matches = theme.filter ? model.vehicles.filter(theme.filter) : model.vehicles;
      if (!matches.length) return [];
      const priced = matches.flatMap(car => car.askingPrice && car.askingPrice > 0 ? [car.askingPrice] : []);
      return [{ label: model.label, stockCount: matches.length, priceFrom: priced.length ? Math.min(...priced) : null }];
    }).slice(0, 3);
    return { title: theme.title, keywords, action: theme.action, modelTargets };
  });
  const modelKeywords = new Set(models.map(model => normalize(model.metric.keyword)));
  return { recommendations, shortlist, growth, topKeywords: ranked.filter(row => !modelKeywords.has(normalize(row.keyword))) };
}
