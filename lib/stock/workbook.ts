import readWorkbook from "read-excel-file/node";
import { dateBefore, maxStockRows, normalize, type Condition, type StockVehicle } from "./model";

type Cell = string | number | boolean | Date | null;
const aliases = {
  stockNumber: ["stock number", "stock no", "stock id", "stock code", "vehicle stock number", "stock ref", "stock reference", "stock #", "unit number"],
  registration: ["registration", "registration number", "reg", "reg no", "reg number", "vrm", "number plate", "registration no"],
  vin: ["vin", "chassis", "chassis number", "chassis no"],
  make: ["make", "manufacturer", "brand", "marque"],
  model: ["model", "vehicle model", "model name", "range"],
  year: ["year", "reg year", "model year", "registration year", "first registered", "registration date", "date registered"],
  trim: ["trim", "derivative", "variant", "grade", "model variant", "version", "vehicle description", "description"],
  condition: ["condition", "new used", "new or used", "stock type", "vehicle type", "vehicle status type"],
  fuel: ["fuel", "fuel type", "powertrain"],
  transmission: ["transmission", "gearbox", "gear box"],
  body: ["body", "body type", "vehicle body"],
  kilometres: ["mileage", "odometer", "km", "mileage km", "kilometres", "kilometers", "miles", "mileage miles", "odometer reading"],
  askingPrice: ["price", "asking price", "retail price", "sale price", "selling price", "advertised price", "advert price", "web price", "retail", "cash price"],
  features: ["features", "options", "equipment", "extras", "optional extras", "spec", "specification"],
  receivedOn: ["date in stock", "stock date", "date received", "received", "acquired on", "date acquired", "arrival date", "stock in date", "date into stock", "in stock since", "date stocked", "date added", "date in"],
  days: ["days in stock", "days on site", "stock days", "age days", "days held", "stock age", "days in inventory", "days"],
  status: ["status", "stock status", "availability", "vehicle status"]
} as const;
const fields = Object.keys(aliases) as (keyof typeof aliases)[];
const unavailable = new Set(["sold", "retail sold", "wholesale sold", "reserved", "delivered", "disposed", "sold out", "off stock", "inactive", "archived", "unavailable", "not for sale", "withdrawn"].map(normalize));

export class StockImportError extends Error {}

function cellText(value: Cell | undefined) {
  return value == null || typeof value === "boolean" || value instanceof Date ? "" : String(value).trim();
}

function cellNumber(value: Cell | undefined) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const cleaned = cellText(value).replace(/(?:EUR|€|\bkm\b|\bmiles\b|\bmi\b)/gi, "").replace(/[,\s]/g, "");
  return /^\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

function columnMap(row: Cell[]) {
  const labels = row.map(cell => normalize(cellText(cell)));
  return Object.fromEntries(fields.map(field => [
    field, row.findIndex((_, index) => aliases[field].some(alias => labels[index] === normalize(alias)))
  ])) as Record<(typeof fields)[number], number>;
}

function dateCell(value: Cell | undefined) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  if (typeof value === "number" && value > 20_000 && value < 100_000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000).toISOString().slice(0, 10);
  }
  const text = cellText(value);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/);
  const irish = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  const parts = iso ? iso.slice(1) : irish ? [irish[3].padStart(4, "20"), irish[2].padStart(2, "0"), irish[1].padStart(2, "0")] : [];
  const candidate = parts.join("-");
  const millis = Date.parse(candidate);
  return parts.length && Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === candidate ? candidate : null;
}

function stockCondition(value: Cell | undefined, sheetName: string): Condition | null {
  const condition = normalize(cellText(value));
  if (["new", "n", "newcar", "newcars"].includes(condition)) return "New";
  if (["used", "u", "preowned", "usedcar", "usedcars"].includes(condition)) return "Used";
  if (["demo", "demonstrator", "exdemo"].includes(condition)) return "Demo";
  const isNew = /\bnew\b/i.test(sheetName);
  const isUsed = /\bused\b/i.test(sheetName);
  if (isNew !== isUsed) return isNew ? "New" : "Used";
  return null;
}

export async function readStockWorkbook(file: File, today: string) {
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 4_000_000) {
    throw new StockImportError("Choose an Excel .xlsx workbook under 4 MB.");
  }

  let sheets;
  try {
    sheets = await readWorkbook(Buffer.from(await file.arrayBuffer()));
  } catch {
    throw new StockImportError("Excel could not open this file. Save it as an unprotected .xlsx workbook and try again.");
  }

  const vehicles = new Map<string, StockVehicle>();
  const problems: string[] = [];
  let skipped = 0;
  for (const { sheet, data } of sheets) {
    if (/^(sold|reserved|archive|inactive|delivered|wholesale)(?:\b|_)/i.test(sheet)) continue;
    const header = data.slice(0, 20).findIndex(row => {
      const { make, model, stockNumber, registration, vin } = columnMap(row);
      return make >= 0 && model >= 0 && Math.max(stockNumber, registration, vin) >= 0;
    });
    if (header < 0) continue;

    const columns = columnMap(data[header]);
    for (const [index, row] of data.slice(header + 1).entries()) {
      const get = (field: keyof typeof columns) => row[columns[field]];
      const label = (field: keyof typeof columns) => cellText(get(field)).slice(0, 120);
      const make = label("make");
      const model = label("model");
      const stockNumber = label("stockNumber");
      const registration = label("registration");
      const vin = label("vin");
      const key = normalize(vin || stockNumber || registration);
      if (unavailable.has(normalize(label("status")))) {
        skipped++;
        continue;
      }
      if (!make && !model && !key) continue;
      if (/^(?:grand)?totals?$/.test(normalize(make || model || stockNumber))) continue;
      if (make === cellText(data[header][columns.make]) && model === cellText(data[header][columns.model])) continue;
      if (!make || !model || !key || vehicles.has(key)) {
        if (problems.length < 5) problems.push(`${sheet}, row ${header + index + 2}`);
        continue;
      }

      const yearValue = get("year");
      const year = Number(dateCell(yearValue)?.slice(0, 4) ?? cellText(yearValue).match(/^\d{4}\b/)?.[0]);
      const date = dateCell(get("receivedOn"));
      const age = cellNumber(get("days"));
      const mileageValue = get("kilometres");
      const mileage = cellNumber(mileageValue);
      const miles = /miles|\bmi\b/i.test(cellText(mileageValue) || "") ||
        normalize(cellText(data[header][columns.kilometres])).includes("miles");
      const price = cellNumber(get("askingPrice"));
      const features = cellText(get("features")).slice(0, 2500).split(/[,;|\n•]+/).map(item => item.trim().slice(0, 90)).filter(Boolean);

      vehicles.set(key, {
        key, stockNumber, registration, vin, make, model,
        year: Number.isInteger(year) && year >= 1900 && year <= Number(today.slice(0, 4)) + 1 ? year : null,
        trim: label("trim"), condition: stockCondition(get("condition"), sheet),
        fuel: label("fuel"), transmission: label("transmission"), body: label("body"),
        kilometres: mileage !== null && mileage >= 0 && mileage <= 2_000_000 ? Math.round(mileage * (miles ? 1.609344 : 1)) : null,
        askingPrice: price && price > 0 && price <= 2_000_000 ? Math.round(price * 100) / 100 : null,
        features: [...new Set(features)].slice(0, 30),
        receivedOn: date && date <= today && date >= "1980-01-01" ? date
          : age !== null && age >= 0 && age <= 20_000 ? dateBefore(today, Math.floor(age)) : null,
        firstSeenOn: today
      });

      if (vehicles.size > maxStockRows) throw new StockImportError(`The workbook contains more than ${maxStockRows} active vehicles.`);
    }
  }

  if (problems.length) {
    throw new StockImportError(`Review ${problems.join("; ")}. Each stock row needs a unique stock number, registration or VIN, plus make and model.`);
  }
  if (!vehicles.size) {
    throw new StockImportError("No active vehicles found. Include Make, Model and a unique Stock Number, Registration or VIN in the workbook.");
  }
  return { vehicles: [...vehicles.values()], skipped };
}
