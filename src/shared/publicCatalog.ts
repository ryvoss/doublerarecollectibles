// Anonymous responses are independent of both the admin listing and preview fixture types.
export type CatalogProduct = {
  slug: string;
  name: string;
  type: string;
  language: string;
  priceCents: number;
  availability: "In stock" | "Low stock" | "Sold out";
  description?: string;
  imageUrl: string | null;
  featured: boolean;
};

export type PublicCatalog = { products: CatalogProduct[] };
