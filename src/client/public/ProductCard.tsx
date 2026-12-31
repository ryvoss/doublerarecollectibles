import type { InventoryProduct } from "./inventoryBrowse";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function ProductCard({ product }: { product: InventoryProduct }) {
  return (
    <li className="store-product">
      <div className="store-product-image">
        {product.image ? <img src={product.image} alt="" /> : "Image unavailable"}
      </div>
      <h2>{product.name}</h2>
      <span>{product.language} &middot; {product.type}</span>
      <strong>{usd.format(product.priceCents / 100)}</strong>
      <span className="store-availability" data-status={product.availability}>
        {product.availability}
      </span>
    </li>
  );
}
