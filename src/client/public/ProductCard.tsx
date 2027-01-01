import { useState } from "react";
import type { MouseEventHandler } from "react";
import type { InventoryProduct } from "./inventoryBrowse";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type ProductProps = { product: InventoryProduct };

export function ProductImage({ product }: ProductProps) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className="store-product-image">
      {product.imageUrl && failed !== product.imageUrl
        ? <img src={product.imageUrl} alt="" onError={() => setFailed(product.imageUrl)} />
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

export default function ProductCard({ product, onOpen, heading: Heading = "h2" }: ProductProps & { heading?: "h2" | "h3"; onOpen: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <li className="store-product">
      <a id={"product-" + product.slug} href={"/inventory/" + product.slug} onClick={onOpen}>
        <ProductImage product={product} />
        <Heading>{product.name}</Heading>
        <span>{product.language} &middot; {product.type}</span>
        <ProductPrice product={product} />
      </a>
    </li>
  );
}
