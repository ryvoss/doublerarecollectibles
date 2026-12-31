export type InventoryProduct = {
  id: string;
  name: string;
  language: string;
  type: string;
  price: string;
  availability: "In stock" | "Low stock" | "Sold out";
  image: string | null;
};

export default function ProductCard({ product }: { product: InventoryProduct }) {
  return (
    <li className="store-product">
      <div className="store-product-image">
        {product.image ? <img src={product.image} alt="" /> : "Image unavailable"}
      </div>
      <span>{product.language}</span>
      <h2>{product.name}</h2>
      <span>{product.type}</span>
      <strong>{product.price}</strong>
      <span className="store-availability" data-status={product.availability}>
        {product.availability}
      </span>
    </li>
  );
}
