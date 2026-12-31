import ProductCard from "./ProductCard";
import { previewProducts } from "./inventoryFixtures";
import "./InventoryPage.css";

const preview = import.meta.env.DEV
  && (import.meta.env.MODE === "development" || import.meta.env.MODE === "test");
const products = preview ? previewProducts() : [];

export default function InventoryPage() {
  return (
    <div className="store-inventory">
      <h1>Inventory</h1>
      {!preview ? (
        <p>Inventory listings are not available yet.</p>
      ) : (
        <div className="store-catalog">
          <div className="store-toolbar">
            <input disabled type="search" aria-label="Search products" placeholder="Search" />
            <button disabled type="button">Filters</button>
            <select disabled aria-label="Sort products">
              <option>Sort by</option>
            </select>
          </div>
          <aside aria-label="Filters">
            <label>
              Product type
              <select disabled><option>All types</option></select>
            </label>
            <label>
              Language
              <select disabled><option>All languages</option></select>
            </label>
            <label>
              Availability
              <select disabled><option>All statuses</option></select>
            </label>
          </aside>
          <div className="store-results">
            <p>{products.length} products &middot; Layout preview</p>
            <ul className="store-grid">
              {products.map(product => <ProductCard key={product.id} product={product} />)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
