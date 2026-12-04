const dayMs = 86_400_000;
const dublinDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Dublin", year: "numeric", month: "2-digit", day: "2-digit" });
const dublinTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Dublin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

export function rollingFuzeyDates(now = new Date()) {
  const today = Date.parse(dublinDay.format(now) + "T00:00:00Z");
  return {
    start: new Date(today - 30 * dayMs).toISOString().slice(0, 10),
    end: new Date(today - dayMs).toISOString().slice(0, 10)
  };
}

export type FuzeyCount = { source: string; leads: number };
export type FuzeySnapshot = {
  period_start: string;
  period_end: string;
  source_counts: FuzeyCount[];
  captured_at: string;
};

const knownSources: Record<string, string> = {
  website: "Website", whatsapp: "WhatsApp", carzone: "Carzone", carsireland: "CarsIreland",
  donedeal: "DoneDeal", unattributed: "Unattributed"
};
const sourceKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

function day(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN;
}

export function parseFuzeyCounts(start: string, end: string, value: string) {
  if (day(end) - day(start) !== 29 * dayMs || end > rollingFuzeyDates().end) {
    throw new Error("Choose 30 complete calendar days. The end date must be yesterday or earlier.");
  }
  const counts = new Map<string, FuzeyCount>();
  const lines = value.trim().split(/\r?\n/);
  if (lines.length > 30) throw new Error("Enter at most 30 source rows.");
  for (const line of lines) {
    const match = line.match(/^([^,\r\n]{1,60}),\s*(\d{1,7})\s*$/);
    if (!match) throw new Error("Enter each source and its count on a new line, such as Carzone,22.");
    const label = match[1].trim();
    const key = sourceKey(label);
    if (!key || counts.has(key)) throw new Error("Enter one row per Fuzey source.");
    counts.set(key, { source: knownSources[key] ?? label, leads: Number(match[2]) });
  }
  return Array.from(counts.values()).sort((a, b) => b.leads - a.leads || a.source.localeCompare(b.source));
}

export function parseCsv(text: string) {
  const values: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { cell += character; index += 1; }
      else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) values.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  row.push(cell.trim());
  if (row.some(Boolean)) values.push(row);
  return values;
}

export function isCarlowFuzeyLink(value: unknown): value is string {
  return typeof value === "string" && /^https:\/\/app\.fuzey\.io\/438\/contacts\/\d{1,24}$/.test(value);
}

function fuzeyTimestamp(value: string) {
  if (!/^20\d\d-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) return null;
  const utc = Date.parse(value.replace(" ", "T") + "Z");
  if (!Number.isFinite(utc)) return null;
  const options = [utc, utc - 3_600_000, utc + 3_600_000]
    .map(candidate => new Date(candidate))
    .filter(candidate => dublinTime.format(candidate) === value);
  return options.length === 1 ? options[0].toISOString() : null;
}

export function parseFuzeyLeadExport(text: string) {
  const [headers = [], ...rows] = parseCsv(text);
  const required = ["Customer Name", "Customer Surname", "Merchant Name", "Date of Enquiry", "Source", "Contact Link"];
  const columns = new Map(headers.map((field, index) => [field, index]));
  if (required.some(column => !columns.has(column)) || !rows.length || rows.length > 2000) {
    throw new Error("Choose a Fuzey Analytics lead export with 1 to 2,000 enquiries.");
  }
  const seen = new Set<string>();
  return rows.map((row, index) => {
    const get = (column: string) => row[columns.get(column) ?? -1] ?? "";
    const name = [get("Customer Name"), get("Customer Surname")].filter(Boolean).join(" ");
    const source = knownSources[sourceKey(get("Source"))] ?? "Unattributed";
    const date = fuzeyTimestamp(get("Date of Enquiry"));
    const url = get("Contact Link");
    const vehicle = get("Vehicle Enquiry");
    const stock = get("Registration or Stock");
    if (get("Merchant Name") !== "Boland Carlow" || !name || name.length > 200 || !date || !isCarlowFuzeyLink(url) || vehicle.length > 200 || stock.length > 50) {
      throw new Error(`Row ${index + 2} has invalid Carlow enquiry data.`);
    }
    const externalId = [url.split("/").at(-1), date, source].join("|");
    if (seen.has(externalId)) throw new Error(`Row ${index + 2} repeats a Fuzey enquiry in this export.`);
    seen.add(externalId);
    return {
      external_id: externalId, customer_name: name, source, occurred_at: date,
      contact_url: url, vehicle_enquiry: vehicle || null, registration_or_stock_number: stock || null
    };
  });
}
