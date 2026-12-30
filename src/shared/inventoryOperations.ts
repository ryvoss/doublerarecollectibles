/** Admin-only planning state. Does not change public availability or accounting. */
export const DEFAULT_INVENTORY_FILTER = "stock";
export const DEFAULT_INVENTORY_SORT = "onHandDesc";
export const MAX_REORDER_POINT = 1_000_000;
export type InventoryFilter = "stock" | "all" | "reorder" | "inbound" | "out";
export type SheetColumn = "product" | "quantity" | "cost" | "totalCost" | "price" | "profit" | "margin" | "total";
export type InventorySort = { column: SheetColumn; descending: boolean } | "onHandDesc" | "onHandAsc" | "name" | "value" | "priority";
export type InventoryState = { productId: number; productName: string; itemId: string; unitsOnHand: number; unitsInbound: number; reorderPoint: number; inventoryValue: number; expectedSalePrice?: number | null; onHandInventoryValue?: number };
export function validReorderPoint(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_REORDER_POINT;
}
export function stockStatus(item: Pick<InventoryState, "unitsOnHand" | "unitsInbound" | "reorderPoint">) {
  if (item.unitsOnHand === 0 && item.unitsInbound === 0) return "Out of Stock";
  if (item.unitsOnHand <= item.reorderPoint) return item.unitsInbound > 0 ? "Restock On The Way" : "Reorder Recommended";
  return "Healthy";
}
export function needsReorder(item: Pick<InventoryState, "unitsOnHand" | "unitsInbound" | "reorderPoint">) {
  // At the threshold is still a shortage; inbound must take stock above it.
  return item.unitsOnHand <= item.reorderPoint && item.unitsOnHand + item.unitsInbound <= item.reorderPoint;
}
export function reorderPriority(item: InventoryState) {
  return ["Out of Stock", "Reorder Recommended", "Restock On The Way", "Healthy"].indexOf(stockStatus(item));
}
export function physicalStock(item: Pick<InventoryState, "unitsOnHand" | "reorderPoint">) {
  if (!item.unitsOnHand) return "Out of Stock";
  if (!item.reorderPoint || item.unitsOnHand > item.reorderPoint) return "Plenty";
  return item.unitsOnHand <= Math.max(1, Math.floor(item.reorderPoint * 0.3)) ? "Dangerously Low" : "Low";
}

function expectedRevenueCents(quantity: number, price: number | null) {
  return price === null ? null : Math.round(price * 100) * quantity;
}

export function estimates(item: InventoryState, price = item.expectedSalePrice ?? null) {
  const quantity = item.unitsOnHand;
  const basis = Math.round((item.onHandInventoryValue ?? NaN) * 100);
  const cost = quantity && Number.isFinite(basis) ? basis / quantity / 100 : null;
  const revenue = expectedRevenueCents(quantity, price);
  const total = cost === null || revenue === null ? null : (revenue - basis) / 100;
  return { quantity, cost, totalCost: cost === null ? null : basis / 100, price, total, profit: total === null ? null : total / quantity,
    margin: total === null || !revenue ? null : total * 10000 / revenue };
}

type SealedEstimate = { unitsOnHand: number; onHandInventoryValue: number; expectedSalePrice: number | null };
type PackEstimate = { packsOnHand: number; remainingCostBasis: number; expectedRetailValue: number | null };

export function inventoryTotals(products: SealedEstimate[], packs: PackEstimate[]) {
  let cost = 0;
  let revenue = 0;
  let pricedCost = 0;
  let missing = 0;

  function include(basis: number, expectedCents: number | null) {
    const cents = Math.round(basis * 100);
    cost += cents;
    if (expectedCents === null) {
      missing++;
      return;
    }
    pricedCost += cents;
    revenue += expectedCents;
  }

  for (const product of products) {
    if (product.unitsOnHand <= 0) continue;
    const price = product.expectedSalePrice;
    include(product.onHandInventoryValue, expectedRevenueCents(product.unitsOnHand, price ?? null));
  }
  // Box conversions already transferred this basis out of the sealed inventory.
  for (const pack of packs) {
    if (pack.packsOnHand <= 0) continue;
    include(pack.remainingCostBasis, pack.expectedRetailValue == null ? null : Math.round(pack.expectedRetailValue * 100));
  }
  const profit = revenue - pricedCost;
  return { cost: cost / 100, revenue: revenue / 100, profit: profit / 100, missing,
    margin: revenue ? profit * 100 / revenue : null };
}

export function selectInventory<T extends InventoryState>(items: T[], filter: InventoryFilter = DEFAULT_INVENTORY_FILTER, sort: InventorySort = DEFAULT_INVENTORY_SORT, search = ""): T[] {
  const query = search.trim().toLowerCase();
  return items.filter(item => `${item.itemId} ${item.productName}`.toLowerCase().includes(query) &&
    (filter === "all" || (filter === "stock" ? item.unitsOnHand > 0 : filter === "reorder" ? needsReorder(item) : filter === "inbound" ? item.unitsInbound > 0 : item.unitsOnHand === 0)))
    .sort((a, b) => {
      if (typeof sort === "object") {
        const { column, descending } = sort;
        const left = column === "product" ? a.productName : estimates(a)[column];
        const right = column === "product" ? b.productName : estimates(b)[column];
        if (left === null || right === null) return Number(left === null) - Number(right === null) || a.productId - b.productId;
        const delta = typeof left === "string" ? left.localeCompare(String(right), "en") : left - Number(right);
        return (descending ? -delta : delta) || a.productId - b.productId;
      }
      const difference = sort === "onHandDesc" ? b.unitsOnHand - a.unitsOnHand
        : sort === "onHandAsc" ? a.unitsOnHand - b.unitsOnHand
        : sort === "value" ? b.inventoryValue - a.inventoryValue
        : sort === "priority" ? reorderPriority(a) - reorderPriority(b) || a.unitsOnHand - b.unitsOnHand
        : a.productName.localeCompare(b.productName, "en");
      return difference || a.productId - b.productId;
    });
}
