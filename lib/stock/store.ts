import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { rankStock, stockInsightLimit, usedStock } from "./insights";
import { fetchStockMarket } from "./market-feed";
import { stockDate, type MarketCoverage, type StockInsight, type StockVehicle } from "./model";

export type StockInventory = { revision: string; vehicles: StockVehicle[]; uploaded_at: string };
export type StockReport = { cards: StockInsight[]; coverage: MarketCoverage[]; generated_at: string };

export async function refreshStockInsights() {
  const admin = createAdminClient();
  const now = new Date();
  const day = stockDate(now);
  const { data: inventory, error: inventoryError } = await admin.from("stock_list_inventory")
    .select("revision, vehicles, uploaded_at").eq("id", 1).maybeSingle<StockInventory>();
  if (inventoryError) throw inventoryError;
  if (!inventory) return { status: "no-stock" as const, cars: 0, markets: 0 };

  const reports = admin.from("stock_list_insights");
  const { data: previous, error: previousError } = await reports.select("cards, coverage, generated_at")
    .eq("inventory_revision", inventory.revision).eq("report_date", day).maybeSingle<StockReport>();
  if (previousError) throw previousError;
  const usedKeys = new Set(usedStock(inventory.vehicles).map(car => car.key));
  const previousIsCurrent = previous?.cards.length === Math.min(stockInsightLimit, usedKeys.size)
    && previous.cards.every(card => usedKeys.has(card.key));
  if (previous && previousIsCurrent && now.getTime() - Date.parse(previous.generated_at) < 10 * 60_000) {
    return { status: "current" as const, cars: previous.cards.length, markets: previous.coverage.filter(source => source.state === "current").length };
  }

  const { listings, coverage } = await fetchStockMarket(now);
  const markets = coverage.filter(source => source.state === "current").length;
  if (!markets && previous?.coverage.some(source => source.state === "current")) {
    return { status: "market-unavailable" as const, cars: previous.cards.length, markets };
  }
  const cards = rankStock(inventory.vehicles, listings, day);
  const { error } = await reports.upsert({
    inventory_revision: inventory.revision, report_date: day, cards, coverage, generated_at: now.toISOString()
  });
  if (error) throw error;
  return { status: "refreshed" as const, cars: cards.length, markets };
}
