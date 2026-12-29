import type { AdminPublicListingItem } from "../../shared/publicInventory";
import type { CatalogProduct } from "../components/ProductModal";
import type { FundsSummary, InventorySummaryItem } from "./adminTypes";
import { queryOptions } from "@tanstack/react-query";
import { adminFetch } from "../adminFetch";

const operational = 15_000;
const records = 45_000;
const reference = 120_000;

type AdminResource = "products" | "inventory" | "packs" | "funds" | "shows" | "showPacks" | "credits" | "orders" | "sales" | "accounting" | "reports" | "recommendations" | "position" | "snapshots" | "storefront" | "whatIf";
const reporting = 60_000;

export const adminKey = {
  resource: (resource: AdminResource) => ["admin", resource] as const,
  item: (resource: AdminResource, projection: string, ...scope: (string | number | null)[]) =>
    ["admin", resource, projection, ...scope] as const,
};

export class AdminReadError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function read<T>(queryKey: ReturnType<typeof adminKey.item>, path: string, staleTime: number) {
  return queryOptions({
    queryKey, staleTime,
    queryFn: async ({ signal }): Promise<T> => {
      const response = await adminFetch(path, { signal, cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        signal.throwIfAborted();
        throw new AdminReadError(response.status, typeof body?.error === "string" ? body.error : "Admin data could not be loaded.");
      }
      const data = await response.json() as T;
      signal.throwIfAborted();
      return data;
    },
  });
}

const { item } = adminKey;

export function normalizedSearch(values: URLSearchParams) {
  const entries = new URLSearchParams([...values].filter(([, value]) => value !== ""));
  entries.sort();
  return entries.toString();
}

export const adminQuery = {
  products: () => read<CatalogProduct[]>(item("products", "list"), "/api/products", reference),
  inventory: () => read<InventorySummaryItem[]>(item("inventory", "summary"), "/api/inventory", operational),
  ownedInventory: () => read<InventorySummaryItem[]>(item("inventory", "owned"), "/api/inventory?scope=owned", operational),
  inventoryDetail: <T>(id: number | null) => read<T>(item("inventory", "detail", id), `/api/inventory/${id}`, operational),
  ownedPackInventory: <T>() => read<T>(item("packs", "owned"), "/api/pack-pools/inventory?scope=owned", operational),
  availablePacks: <T>() => read<T>(item("packs", "available"), "/api/shows/packs/available", operational),
  funds: () => read<FundsSummary>(item("funds", "summary"), "/api/funds/summary", operational),
  entries: <T>() => read<T>(item("funds", "entries"), "/api/funds/entries", operational),
  shows: <T>() => read<T>(item("shows", "list"), "/api/shows", records),
  saleShowOptions: <T>() => read<T>(item("shows", "sale-options"), "/api/shows/sale-options", reference),
  activeVisit: <T>() => read<T>(item("shows", "active"), "/api/shows/active-visit", operational),
  showPacks: <T>(id: number) => read<T>(item("showPacks", "visit", id), `/api/shows/visits/${id}/pack-snapshots`, operational),
  visit: <T>(id: number | null) => read<T>(item("shows", "visit", id), `/api/shows/visits/${id}`, records),
  visitPerformance: <T>(id: number | null) => read<T>(item("shows", "visit-performance", id), `/api/shows/visits/${id}/performance`, records),
  showPerformance: <T>(id: number) => read<T>(item("shows", "show-performance", id), `/api/shows/${id}/performance`, records),
  credits: <T>() => read<T>(item("credits", "history"), "/api/orders/supplier-credits", operational),
  orders: <T>() => read<T>(item("orders", "list"), "/api/orders", records),
  order: <T>(id: number | null) => read<T>(item("orders", "detail", id), `/api/orders/${id}`, records),
  sales: <T>() => read<T>(item("sales", "list"), "/api/sales", records),
  ledger: <T>(range = "This Month", from = "", to = "") => {
    const scope = normalizedSearch(new URLSearchParams({ range, ...(range === "Custom" ? { from, to } : {}) }));
    return read<T>(item("accounting", "ledger", scope), `/api/accounting/ledger?${scope}`, records);
  },
  performance: <T>(filters: URLSearchParams) => {
    const scope = normalizedSearch(filters);
    return read<T>(item("reports", "performance", scope), `/api/reports/performance?${scope}`, reporting);
  },
  profitability: <T>() => read<T>(item("reports", "profitability"), "/api/sales/product-performance", reporting),
  reinvestment: <T>(horizon: number | string) => read<T>(item("recommendations", "reinvestment", String(horizon)), `/api/reports/reinvestment?horizon=${horizon}`, reporting),
  position: <T>() => read<T>(item("position", "current"), "/api/reports/business-position", reporting),
  snapshotHistory: <T>(interval: "weekly" | "monthly") => ({
    ...read<T>(item("snapshots", "history", interval), `/api/reports/business-position-snapshots?interval=${interval}`, Infinity),
    retry: false, refetchOnMount: false as const, refetchOnWindowFocus: false as const, refetchOnReconnect: false as const,
  }),
  site: <T>() => read<T>(item("storefront", "settings"), "/api/site", reference),
  siteShows: <T>() => read<T>(item("storefront", "shows"), "/api/site/shows", reference),
  editorial: <T>() => read<T>(item("storefront", "editorial"), "/api/site/content", reference),
  listings: () => read<AdminPublicListingItem[]>(item("storefront", "listings"), "/api/products/public-listings", reference),
  scenarios: <T>(kind: "sales" | "orders") => read<T>(item("whatIf", kind), kind === "sales" ? "/api/what-if-scenarios" : "/api/what-if-scenarios/orders", records),
  simulationStock: <T>() => read<T>(item("whatIf", "stock"), "/api/what-if-scenarios/inventory", operational),
};
