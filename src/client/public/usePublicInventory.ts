import { QueryClient, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { CatalogProduct, PublicCatalog } from "../../shared/publicCatalog";

const catalog = "/api/public/catalog";
const refreshMs = 30_000;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;

function readProduct(product: CatalogProduct): CatalogProduct {
  if (!product || typeof product.slug !== "string" || !slugPattern.test(product.slug) || !product.name?.trim() ||
      !product.type?.trim() || !product.language?.trim() || typeof product.featured !== "boolean" ||
      !Number.isSafeInteger(product.priceCents) || product.priceCents < 0 ||
      !["In stock", "Low stock", "Sold out"].includes(product.availability)) {
    throw new Error("Invalid catalog entry");
  }
  const prefix = "/api/public/catalog-images/" + product.slug + "/";
  const url = product.imageUrl;
  if (typeof url === "string" && url.startsWith(prefix) && /^[0-9a-f]{64}\.webp$/.test(url.slice(prefix.length))) {
    return product;
  }
  return { ...product, imageUrl: null };
}

export function usePublicInventory(pathname: string) {
  // Public browsing is independent of authenticated query scopes and admin session setup.
  const [client] = useState(() => new QueryClient());
  useEffect(() => {
    client.mount();
    return () => client.unmount();
  }, [client]);
  const slug = pathname.startsWith("/inventory/") ? pathname.slice("/inventory/".length) : null;
  const endpoint = slug === null ? catalog : catalog + "/" + slug;
  const query = useQuery({
    queryKey: [endpoint],
    enabled: !pathname.startsWith("/shows/") && pathname !== "/shows",
    staleTime: slug === null ? refreshMs : 0,
    // Admin saves happen outside this query scope. Recheck on return, and while a shopper stays on the page.
    refetchOnWindowFocus: "always",
    refetchInterval: refreshMs,
    // Keep the grid for Back, but check a detail link again after leaving it.
    gcTime: slug === null ? 5 * 60_000 : 0,
    retry: false,
    networkMode: "always",
    queryFn: async (): Promise<CatalogProduct[]> => {
      if (slug !== null && !slugPattern.test(slug)) return [];
      const response = await fetch(endpoint, { credentials: "omit", redirect: "error", cache: "no-store" });
      if (slug === null) {
        if (!response.ok) throw new Error("Inventory unavailable");
        const body: PublicCatalog = await response.json();
        return body.products.map(readProduct);
      }
      const list = client.getQueryState<CatalogProduct[]>([catalog]);
      const previous = list?.data;
      const cached = previous?.some(item => item.slug === slug);
      if (response.status === 404) {
        if (previous && cached) {
          client.setQueryData([catalog], previous.filter(item => item.slug !== slug), { updatedAt: list.dataUpdatedAt });
        }
        return [];
      }
      if (!response.ok) throw new Error("Inventory unavailable");
      const product = readProduct(await response.json());
      if (product.slug !== slug) throw new Error("Unexpected product");
      if (previous && !cached) {
        // A republished detail was absent from this grid. Reload its server order on return.
        client.removeQueries({ queryKey: [catalog], exact: true });
      } else if (previous) {
        // A detail recheck must not make the rest of the catalog look fresher than it is.
        client.setQueryData([catalog], previous.map(item => item.slug === slug ? product : item),
          { updatedAt: list.dataUpdatedAt });
      }
      return [product];
    },
  }, client);
  return {
    products: query.isError ? [] : query.data ?? [],
    loading: query.isPending && query.isEnabled,
    failed: query.isError && query.isEnabled,
    retry: () => void query.refetch(),
  };
}
