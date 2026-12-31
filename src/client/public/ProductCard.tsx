import { useState } from "react";
import type { MouseEventHandler } from "react";
import type { InventoryProduct } from "./inventoryBrowse";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type ProductProps = { product: InventoryProduct };

export function ProductImage({ product }: ProductProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="store-product-image">
      {product.image && !failed
        ? <img src={product.image} alt="" onError={() => setFailed(true)} />
        : "Image unavailable"}
    </div>
  );
}

export function ProductPrice({ product }: ProductProps) {
  return (
    <>
      <strong>{usd.format(product.priceCents / 100)}</strong>
      <span className="store-availability" data-status={product.availability}>
        {product.availability}
      </span>
    </>
  );
}

export default function ProductCard({ product, onOpen }: ProductProps & { onOpen: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <li className="store-product">
      <a id={"product-" + product.slug} href={"/inventory/" + product.slug} onClick={onOpen}>
        <ProductImage product={product} />
        <h2>{product.name}</h2>
        <span>{product.language} &middot; {product.type}</span>
        <ProductPrice product={product} />
      </a>
    </li>
  );
}
