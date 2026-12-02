import { QueryClient, useQueryClient } from "@tanstack/react-query";
import type { DataTag, QueryFilters, QueryKey } from "@tanstack/react-query";
import { adminKey, AdminReadError } from "./adminQueries";
import type { BusinessResource } from "../businessRefresh";

const retiredClients = new WeakSet<QueryClient>();

export function createAdminQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 5 * 60_000,
        staleTime: 45_000,
        refetchOnMount: true,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: (attempt, error) => attempt < 1 && (error instanceof TypeError || (error instanceof AdminReadError && error.status >= 500)),
      },
      mutations: { retry: false, networkMode: "always" },
    },
  });
}

const invalidations: Record<BusinessResource, QueryKey[]> = {
  inventory: [adminKey.resource("inventory"), adminKey.resource("packs"), adminKey.item("whatIf", "stock")],
  funds: [adminKey.resource("funds")],
  accounting: [adminKey.resource("accounting")],
  shows: [adminKey.resource("shows"), adminKey.item("storefront", "shows"), adminKey.item("storefront", "settings")],
  credits: [adminKey.resource("credits")],
  position: [adminKey.resource("position")],
  recommendations: [adminKey.resource("recommendations")],
  sales: [adminKey.resource("sales"), adminKey.resource("reports")],
  reports: [adminKey.resource("reports")],
  showPacks: [adminKey.resource("showPacks")],
  orders: [adminKey.resource("orders")],
  products: [adminKey.resource("products"), adminKey.item("storefront", "listings")],
};

export function invalidateAdminQueries(client: QueryClient, resources?: readonly BusinessResource[]) {
  if (retiredClients.has(client)) return Promise.resolve();
  const keys = resources ? resources.flatMap(resource => invalidations[resource] ?? []) : Object.values(invalidations).flat();
  const filters: QueryFilters = {
    predicate: query => keys.some(key => key.every((part, index) => query.queryKey[index] === part)),
  };
  // Abort even an initial GET before starting a post-commit read.
  void client.cancelQueries(filters);
  return client.invalidateQueries(filters);
}

export function clearAdminQueries(client: QueryClient) {
  void client.cancelQueries();
  client.clear();
}

export function retireAdminQueries(client: QueryClient) {
  retiredClients.add(client);
  clearAdminQueries(client);
}

export function useAdminInvalidation() {
  const client = useQueryClient();
  return (...resources: BusinessResource[]) => {
    void invalidateAdminQueries(client, resources);
  };
}

export function setConfirmedAdminData<T>(
  client: QueryClient,
  queryKey: DataTag<QueryKey, T, Error>,
  update: T | ((current: T | undefined) => T | undefined),
) {
  if (retiredClients.has(client)) return;
  void client.cancelQueries({ queryKey, exact: true });
  client.setQueryData<T, QueryKey, T>(queryKey, update);
}
