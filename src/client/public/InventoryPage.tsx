import type { MouseEvent } from "react";
import { useEffect, useRef } from "react";
import ProductCard from "./ProductCard";
import { browseInventory, categoryLabel, sortOptions } from "./inventoryBrowse";
import { products } from "./inventoryFixtures";
import "./InventoryPage.css";

type InventoryProps = {
  search: string;
  onNavigate: (path: string, replace?: boolean) => void;
};

export default function InventoryPage(props: InventoryProps) {
  return (
    <div className="store-inventory">
      <h1>Inventory</h1>
      {products.length ? (
        <InventoryBrowser {...props} />
      ) : (
        <p>Inventory listings are not available yet.</p>
      )}
    </div>
  );
}

function InventoryBrowser({ search, onNavigate }: InventoryProps) {
  const input = useRef<HTMLInputElement>(null);
  const lastEdit = useRef<string | null>(null);
  const categoriesRef = useRef<HTMLElement>(null);
  const params = new URLSearchParams(search);
  const { categories, languages, query, category, language, inStock, sort, matches } = browseInventory(products, params);
  const filtered = Boolean(query.trim() || category || language || inStock);

  useEffect(() => {
    // A restored category may be beyond the phone's visible strip.
    categoriesRef.current?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [category]);

  function change(values: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const suffix = next.toString();
    onNavigate(suffix ? "/inventory?" + suffix : "/inventory", replace);
  }

  function openProduct(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const inventoryReturn = "/inventory" + search;
    history.replaceState({ ...history.state, inventoryScroll: window.scrollY }, "");
    onNavigate(event.currentTarget.pathname);
    history.replaceState({ ...history.state, inventoryReturn }, "");
  }

  function clearSearch() {
    change({ q: "" });
    input.current?.focus();
  }

  function reset() {
    change({ q: "", type: "", language: "", stock: "" });
    input.current?.focus();
  }

  return (
    <div className="store-catalog">
      <div className="store-search">
        <input
          ref={input}
          type="search"
          aria-label="Search inventory"
          placeholder="Search name, set, type, language"
          value={query}
          onBlur={() => { lastEdit.current = null; }}
          onKeyDown={event => {
            if (event.key === "Enter") lastEdit.current = null;
          }}
          onChange={event => {
            // A single edit should take one Back press, regardless of length.
            change({ q: event.target.value }, lastEdit.current === query);
            lastEdit.current = event.target.value;
          }}
        />
        {query && (
          <button type="button" onClick={clearSearch}>Clear search</button>
        )}
      </div>
      <nav ref={categoriesRef} className="store-categories" aria-label="Product categories">
        <button type="button" aria-pressed={!category} onClick={() => change({ type: "" })}>All Products</button>
        {categories.map(type => (
          <button type="button" key={type} aria-pressed={type === category} onClick={() => change({ type })}>
            {categoryLabel(type)}
          </button>
        ))}
      </nav>
      <div className="store-toolbar">
        <select
          aria-label="Language"
          data-selected={Boolean(language)}
          value={language}
          onChange={event => change({ language: event.target.value })}
        >
          <option value="">All languages</option>
          {languages.map(item => <option key={item}>{item}</option>)}
        </select>
        <label>
          <input type="checkbox" checked={inStock} onChange={event => change({ stock: event.target.checked ? "1" : "" })} />
          In Stock Only
        </label>
        <select
          aria-label="Sort products"
          data-selected={sort !== "default"}
          value={sort}
          onChange={event => change({ sort: event.target.value === "default" ? "" : event.target.value })}
        >
          {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="store-results">
        <p role="status">
          {matches.length} {matches.length === 1 ? "product" : "products"} &middot; Preview data
        </p>
        {filtered && <button type="button" onClick={reset}>Clear Filters</button>}
      </div>
      {matches.length ? (
        <ul className="store-grid">
          {matches.map(product => <ProductCard key={product.id} product={product} onOpen={openProduct} />)}
        </ul>
      ) : (
        <p className="store-no-matches">No products match your selection. Try a different search or clear the filters.</p>
      )}
    </div>
  );
}
