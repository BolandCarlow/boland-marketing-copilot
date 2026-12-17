import { ageInDays, ageingThreshold, euro, fuelKey, modelKey, normalize, stockAge, transmissionKey, type MarketListing, type StockInsight, type StockVehicle } from "./model";

const dateLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "UTC" });
export const stockInsightLimit = 10;

export function usedStock(vehicles: StockVehicle[]) {
  return vehicles.filter(vehicle => vehicle.condition === "Used" && vehicle.kilometres !== 0);
}

function isBolandCarlow(dealer: string) {
  const key = normalize(dealer);
  return key.includes("boland") && key.includes("carlow");
}

function listingKey(listing: MarketListing) {
  const { dealer, make, model, trim, year, kilometres, askingPrice } = listing;
  return [normalize(dealer), modelKey(make, model), normalize(trim), year, kilometres, askingPrice].join(":");
}

function sameMarket(stock: StockVehicle, listing: MarketListing) {
  if (!stock.year || !listing.year || !stock.condition || stock.condition !== listing.condition) return false;
  if (Math.abs(stock.year - listing.year) > (stock.condition === "New" ? 0 : 1)) return false;
  if (!stock.fuel || !stock.transmission || !listing.fuel || !listing.transmission) return false;
  if (fuelKey(stock.fuel) !== fuelKey(listing.fuel) || transmissionKey(stock.transmission) !== transmissionKey(listing.transmission)) return false;
  if (stock.body && listing.body && normalize(stock.body) !== normalize(listing.body)) return false;
  if (stock.condition === "New") return true;
  const { kilometres } = stock;
  return kilometres !== null && listing.kilometres !== null &&
    Math.abs(kilometres - listing.kilometres) <= Math.max(12_000, kilometres * 0.25);
}

function medianPrice(listings: MarketListing[]) {
  const middle = Math.floor(listings.length / 2);
  const price = listings[middle].askingPrice;
  return listings.length % 2 ? price : (price + listings[middle - 1].askingPrice) / 2;
}

export function rankStock(vehicles: StockVehicle[], listings: MarketListing[], today: string): StockInsight[] {
  const internalIds = new Set(vehicles.flatMap(item => [normalize(item.registration), normalize(item.vin)]).filter(Boolean));
  const market = new Map<string, MarketListing[]>();
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  for (const listing of [...listings].sort((a, b) => a.askingPrice - b.askingPrice)) {
    if (isBolandCarlow(listing.dealer) || internalIds.has(listing.vehicleId)) continue;
    const identity = listingKey(listing);
    if (seen.has(identity) || (listing.vehicleId && seenIds.has(listing.vehicleId))) continue;
    seen.add(identity);
    if (listing.vehicleId) seenIds.add(listing.vehicleId);
    const key = modelKey(listing.make, listing.model);
    const similar = market.get(key) ?? [];
    similar.push(listing);
    market.set(key, similar);
  }

  const ranked = usedStock(vehicles).map(vehicle => {
    const { days: age, label: ageLabel } = stockAge(vehicle, today);
    const reasons: string[] = [];
    let score = Math.min(age, 180) / 4;
    let label = "Stock review";
    const equipment = vehicle.features.find(feature => !/warranty|alloy|bluetooth/i.test(feature));
    let action = equipment
      ? `Show ${equipment.toLowerCase()} in the first few photos and a walkaround. Open the marketplace links and compare the same trim, gearbox and mileage before boosting it.`
      : "Compare the cash price with three similar dealer ads. Put the mileage, trim and warranty terms in the first lines of the listing.";
    if (age >= ageingThreshold) {
      label = ageLabel === "advertised" ? "Long-running advert" : "Ageing stock";
      reasons.push(`${age} days ${ageLabel}.`);
      action = "Check the asking price against three similar dealer ads. Refresh the cover photo, add a walkaround and review enquiries after seven days.";
      score += age >= 90 ? 35 : 22;
    }

    const broad = (market.get(modelKey(vehicle.make, vehicle.model)) ?? []).filter(listing => sameMarket(vehicle, listing));
    const trim = normalize(vehicle.trim);
    const close = trim ? broad.filter(listing => normalize(listing.trim) === trim) : [];
    const enoughPrices = close.length >= 3 && new Set(close.map(listing => normalize(listing.dealer))).size >= 2;
    const median = enoughPrices ? medianPrice(close) : null;
    const price = vehicle.askingPrice;
    if (median && price) {
      const gap = Math.round(Math.abs(price - median));
      if (price > median && gap >= Math.max(500, median * 0.05)) {
        label = "Review price";
        reasons.push(`${euro.format(gap)} above the median asking price of ${close.length} comparable dealer ads.`);
        action = `Ask sales to review the €${gap.toLocaleString("en-IE")} gap and set a minimum price. Update the cash price on each marketplace before boosting the listing.`;
        score += 62;
      } else if (price < median && gap >= Math.max(300, median * 0.03)) {
        label = "Price advantage";
        const cheapestGap = close[0].askingPrice - price;
        reasons.push(cheapestGap > 0
          ? `${euro.format(cheapestGap)} below the lowest of ${close.length} comparable dealer asking prices.`
          : `${euro.format(gap)} below the median asking price of ${close.length} comparable dealer ads.`);
        action = `Lead with the ${euro.format(price)} cash price, mileage and trim. Save the comparable ads and use the same price across every listing.`;
        score += 60;
      }
    } else if (price && vehicle.carzone?.marketPrice && ageInDays(vehicle.carzone.reportDate, today) <= 7) {
      const { marketPrice, reportDate } = vehicle.carzone;
      const gap = Math.round(Math.abs(price - marketPrice));
      if (gap >= Math.max(500, marketPrice * 0.05)) {
        label = "Check market price";
        const direction = price > marketPrice ? "above" : "below";
        reasons.push(`${euro.format(gap)} ${direction} the Carzone market price in the ${dateLabel.format(new Date(reportDate))} export.`);
        action = price < marketPrice ? "Open the marketplace links and record three current cash prices for the same trim and similar mileage. Promote the price if the gap holds."
          : "Bring three current cash prices for the same trim and similar mileage to sales. Agree a price and update each listing before boosting it.";
        score += Math.min(gap / marketPrice * 200, 36);
      }
    } else if (!price) {
      reasons.push("The stock file has no numeric asking price for this car.");
      if (label === "Stock review") label = "Missing price";
      score += 12;
    }

    const trimEvidence = broad.filter(listing => Boolean(listing.trim));
    const uncommonTrim = trim && trimEvidence.length >= 8 && close.length <= 1;
    const featureEvidence = close.filter(listing => listing.features.length > 0);
    const distinctive = featureEvidence.length >= 5 ? vehicle.features.find(feature => {
      const key = normalize(feature);
      return key.length >= 5 && featureEvidence.filter(listing => listing.features.some(item => normalize(item) === key)).length <= 1;
    }) : undefined;
    if (uncommonTrim || distinctive) {
      if (label === "Stock review" || label === "Ageing stock") {
        label = uncommonTrim ? "Uncommon trim" : "Standout equipment";
        action = "Show the distinguishing spec in the lead image, ad copy and a short walkaround.";
      }
      if (uncommonTrim) reasons.push(`${vehicle.trim} appeared on ${close.length} of ${trimEvidence.length} similar ads with a stated trim.`);
      if (distinctive) reasons.push(`${distinctive} was listed in at most one of ${featureEvidence.length} comparable ads that reported equipment. Verify it on this car before advertising.`);
      score += 45;
    }
    if (!reasons.length && age) reasons.push(`${age} days ${ageLabel}.`);
    if (!reasons.length) reasons.push("Check this car’s listing for a price, clear photos and a spec highlight.");

    const examples = (uncommonTrim ? broad : close).slice(0, 5).map(({ source, url, dealer, askingPrice, year, kilometres, trim }) => ({
      source, url, dealer, askingPrice, year, kilometres, trim
    }));
    return {
      score,
      insight: { key: vehicle.key, label, reasons, action, age, median, matchCount: close.length, examples }
    };
  });

  return ranked.sort((a, b) =>
    b.score - a.score || b.insight.age - a.insight.age || a.insight.key.localeCompare(b.insight.key)
  ).slice(0, stockInsightLimit).map(row => row.insight);
}
