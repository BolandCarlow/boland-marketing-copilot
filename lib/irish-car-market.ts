import type { KeywordMetric } from "./search-demand-keywords";
import { normalize } from "./stock/model";

const franchiseMakes = new Set(["skoda", "peugeot", "volvo", "mazda"]);

const makes = {
  "Alfa Romeo": "Giulia|Stelvio|Tonale|Junior",
  Alpine: "A110|A290",
  "Aston Martin": "DBX|Vantage",
  Audi: "A1|A3|A4|A5|A6|Q2|Q3|Q4 e-tron|Q5|Q6 e-tron|Q7",
  BMW: "1 Series|3 Series|5 Series|X1|X2|X3|X5|i4|iX1|iX3",
  BYD: "Atto 2|Atto 3|Dolphin|Dolphin Surf|Seal|Seal U|Sealion 7",
  Citroën: "C3|C3 Aircross|C4|C5 Aircross|e-C3|Berlingo",
  Cupra: "Born|Formentor|Terramar|Tavascan|Leon",
  Dacia: "Sandero|Duster|Jogger|Spring|Bigster",
  DS: "3|4|7|N°8",
  Fiat: "500|500e|600|Panda|Grande Panda",
  Ford: "Fiesta|Focus|Puma|Kuga|Explorer|Capri|Mustang Mach-E|Ranger|Tourneo Custom",
  GWM: "Ora 03|Haval H6",
  Honda: "Jazz|Civic|HR-V|ZR-V|CR-V|e:Ny1",
  Hyundai: "i10|i20|i30|Bayon|Kona|Kona Electric|Tucson|Santa Fe|Inster|Ioniq 5|Ioniq 6|Ioniq 9",
  Ineos: "Grenadier",
  Jaguar: "F-Pace|I-Pace|XE|XF",
  Jaecoo: "5|7|8",
  Jeep: "Avenger|Renegade|Compass|Wrangler",
  Kia: "Picanto|Stonic|Ceed|Seltos|Niro|Sportage|Sorento|EV2|EV3|EV4|EV5|EV6|EV9|PV5",
  "Land Rover": "Defender|Discovery|Discovery Sport|Range Rover|Range Rover Evoque|Range Rover Sport|Range Rover Velar",
  Leapmotor: "T03|B10|C10",
  Lexus: "LBX|UX|NX|RX|RZ|ES",
  "Lynk & Co": "01|02|08",
  Mazda: "2|3|6e|CX-30|CX-5|CX-60|CX-80|CX-6e|MX-5",
  Maxus: "Mifa 9|T90 EV|eTerron 9",
  "Mercedes-Benz": "A-Class|C-Class|E-Class|CLA|GLA|GLB|GLC|GLE|EQA|EQB|EQE",
  MG: "3|4|5|ZS|HS|S5 EV|Cyberster",
  Mini: "Cooper|Countryman|Aceman",
  Mitsubishi: "ASX|Outlander|Eclipse Cross",
  Nissan: "Micra|Juke|Qashqai|X-Trail|Leaf|Ariya|Townstar",
  Omoda: "5|9|E5",
  Opel: "Corsa|Astra|Mokka|Frontera|Grandland|Combo Life",
  Peugeot: "208|2008|308|3008|5008|408|E-208|E-2008|E-3008|E-5008|Rifter",
  Polestar: "2|3|4",
  Porsche: "911|Macan|Cayenne|Taycan",
  Renault: "Clio|Captur|Symbioz|Austral|Arkana|Rafale|Scenic E-Tech|Megane E-Tech|5 E-Tech|4 E-Tech",
  SEAT: "Ibiza|Arona|Leon|Ateca|Tarraco",
  Škoda: "Fabia|Scala|Kamiq|Karoq|Kodiaq|Octavia|Superb|Enyaq|Elroq",
  Smart: "#1|#3|#5",
  KGM: "Tivoli|Korando|Torres|Actyon|Rexton|Musso",
  Subaru: "Forester|Outback|Crosstrek|Solterra",
  Suzuki: "Swift|Vitara|S-Cross|Ignis|Across|e Vitara",
  Tesla: "Model 3|Model Y|Model S|Model X",
  Toyota: "Aygo X|Yaris|Yaris Cross|Corolla|Corolla Cross|C-HR|RAV4|RAV4 Hybrid|Prius|Camry|bZ4X|Urban Cruiser|Land Cruiser|Hilux",
  Volkswagen: "Polo|Golf|T-Cross|Taigo|T-Roc|Tiguan|Tayron|Touareg|Passat|ID.3|ID.4|ID.5|ID.7|ID. Buzz|Caddy",
  Volvo: "XC40|XC60|XC90|EX30|EX40|EX60|EX90|EC40|ES90|V60|V90",
  Xpeng: "G6|G9|P7",
  Zeekr: "X|001|7X"
} as const;

const dealerships = [
  "Boland Carlow",
  "SA Moore Carlow",
  "Michael Lyng Motors Carlow",
  "Dooley Motors Carlow",
  "Sheehy Motors Carlow",
  "Autoimage Carlow",
  "Fitzpatricks Garage Carlow",
  "Active Cars Carlow",
  "Corrigan Cars",
  "Joe Duffy Group",
  "Windsor Motors",
  "Kearys Motor Group",
  "Spirit Motor Group"
];

const comparisonGroups = [
  ["Family SUVs", ["Hyundai Tucson", "Kia Sportage", "Toyota RAV4", "Škoda Kodiaq", "Peugeot 3008"]],
  ["Electric SUVs", ["Tesla Model Y", "Volkswagen ID.4", "Kia EV3", "Škoda Elroq", "Volvo EX30"]],
  ["Seven-seaters", ["Dacia Jogger", "Kia Sorento", "Nissan X-Trail", "Peugeot 5008", "Volvo XC90"]],
  ["Small cars", ["Toyota Yaris", "Hyundai i20", "Volkswagen Polo", "Škoda Fabia", "Peugeot 208"]]
] as const;

const brandKeywords = Object.keys(makes).map(make => ({
  label: make,
  term: `${make === "Smart" || make === "Mini" ? `${make} cars` : make === "DS" ? "DS Automobiles" : make} Ireland`,
  franchise: franchiseMakes.has(normalize(make))
}));

const modelKeywords = Object.entries(makes).flatMap(([make, models]) => models.split("|").map(model => {
  const label = make === "Mazda" && /^\d/.test(model) ? `${make}${model}` : `${make} ${model}`;
  return { label, term: label, franchise: franchiseMakes.has(normalize(make)) };
}));

const dealerKeywords = dealerships.map(label => ({ label, term: label, franchise: label === "Boland Carlow" }));

export const marketResearchTerms = [...brandKeywords, ...modelKeywords, ...dealerKeywords].map(entry => entry.term);

type MarketEntry = { label: string; term: string; franchise: boolean; metric: KeywordMetric | undefined };

export function buildIrishCarMarket(keywords: KeywordMetric[]) {
  const byTerm = new Map(keywords.map(metric => [normalize(metric.keyword), metric]));
  const read = (entries: Omit<MarketEntry, "metric">[]) => entries.map(entry => ({
    ...entry, metric: byTerm.get(normalize(entry.term))
  }));
  const rank = (first: MarketEntry, second: MarketEntry) => (second.metric?.latest ?? -1) - (first.metric?.latest ?? -1)
    || (second.metric?.average ?? -1) - (first.metric?.average ?? -1)
    || first.label.localeCompare(second.label, "en-IE");
  const hasVolume = ({ metric }: MarketEntry) => (metric?.average ?? 0) > 0 || (metric?.latest ?? 0) > 0;
  const brands = read(brandKeywords).filter(hasVolume).sort(rank);
  const models = read(modelKeywords).filter(hasVolume).sort(rank);
  const dealers = read(dealerKeywords).sort(rank);
  const rising = models.filter(entry => !entry.franchise && (entry.metric?.latest ?? 0) >= 100 && (entry.metric?.threeMonthChange ?? 0) > 0)
    .sort((a, b) => (b.metric?.threeMonthChange ?? 0) - (a.metric?.threeMonthChange ?? 0) || rank(a, b)).slice(0, 5);

  return {
    brands, models, dealers, rising,
    comparisons: comparisonGroups.map(([label, terms]) => ({ label, terms }))
  };
}
