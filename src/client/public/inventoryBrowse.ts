export type InventoryProduct = {
  id: string;
  name: string;
  language: string;
  type: string;
  set?: string;
  priceCents: number;
  availability: "In stock" | "Low stock" | "Sold out";
  image: string | null;
};

export function categoryLabel(type: string) {
  return type + (type.toLowerCase().endsWith(" box") ? "es" : "s");
}

export const sortOptions = {
  default: "Default order",
  "price-asc": "Price: Low to High",
  "price-desc": "Price: High to Low",
  name: "Name: A–Z",
};

export function browseInventory(products: readonly InventoryProduct[], params: URLSearchParams) {
  const categories = [...new Set(products.map(product => product.type))];
  const languages = [...new Set(products.map(product => product.language))].sort();
  const type = params.get("type") ?? "";
  const requestedLanguage = params.get("language") ?? "";
  const category = categories.includes(type) ? type : "";
  const language = languages.includes(requestedLanguage) ? requestedLanguage : "";
  const inStock = params.get("stock") === "1";
  const query = params.get("q") ?? "";
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const order = params.get("sort") ?? "";
  const sort = Object.hasOwn(sortOptions, order) ? order : "default";

  const matches = products.filter(product => {
    if (category && product.type !== category) return false;
    if (language && product.language !== language) return false;
    if (inStock && product.availability === "Sold out") return false;
    const text = [product.name, product.language, categoryLabel(product.type), product.set].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });

  matches.sort((a, b) => {
    switch (sort) {
      case "price-asc": return a.priceCents - b.priceCents;
      case "price-desc": return b.priceCents - a.priceCents;
      case "name": return a.name.localeCompare(b.name, "en");
      default: return Number(a.availability === "Sold out") - Number(b.availability === "Sold out");
    }
  });

  return { categories, languages, query, category, language, inStock, sort, matches };
}
