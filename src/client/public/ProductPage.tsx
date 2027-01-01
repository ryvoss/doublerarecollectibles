import type { MouseEvent } from "react";
import { ProductImage, ProductPrice } from "./ProductCard";
import type { InventoryProduct } from "./inventoryBrowse";

type ProductPageProps = {
  product?: InventoryProduct;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  onNavigate: (path: string) => void;
};

export default function ProductPage({ product, onNavigate, loading, failed, retry }: ProductPageProps) {
  const previous = window.history.state?.inventoryReturn;
  const fromInventory = typeof previous === "string" && /^\/inventory(?:\?|$)/.test(previous);

  function back(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (fromInventory) window.history.back();
    else onNavigate("/inventory");
  }

  const specs = product ? Object.entries(product.specifications ?? {}) : [];
  if (product?.set) specs.unshift(["Set", product.set]);

  return (
    <div className="store-detail">
      <a className="store-back" href={fromInventory ? previous : "/inventory"} onClick={back}>
        Back to Inventory
      </a>
      {loading ? <p role="status">Loading product...</p> : failed ? (
        <div role="alert" className="store-inventory-alert">
          <h1>Product unavailable</h1>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      ) : product ? (
        <article>
          <ProductImage product={product} />
          <div>
            <p>{product.language} &middot; {product.type}</p>
            <h1>{product.name}</h1>
            <ProductPrice product={product} />
            {specs.length > 0 && (
              <section>
                <h2>Specifications</h2>
                <dl>
                  {specs.map(([key, value]) => (
                    <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                  ))}
                </dl>
              </section>
            )}
            {product.description && (
              <section>
                <h2>Description</h2>
                <p>{product.description}</p>
              </section>
            )}
          </div>
        </article>
      ) : <h1>Product Not Found</h1>}
    </div>
  );
}
