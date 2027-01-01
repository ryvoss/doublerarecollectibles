import { ShowStatus, type Calendar } from "./usePublicShows";
import type { MouseEvent } from "react";
import { browseInventory, categoryLabel, type InventoryProduct } from "./inventoryBrowse";
import ProductCard from "./ProductCard";
import { ShowRow } from "./ShowsPage";
import "./InventoryPage.css";
import "./HomePage.css";

export default function HomePage({ calendar, products, onNavigate }: { calendar: Calendar; products: readonly InventoryProduct[]; onNavigate: (path: string) => void }) {
  const { today, next } = calendar;
  const { categories, matches } = browseInventory(products, new URLSearchParams());
  const featured = matches.filter(product => product.featured && product.availability !== "Sold out").slice(0, 4);

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const { pathname, search } = event.currentTarget;
    onNavigate(pathname + search);
  }

  return (
    <div className="store-home">
      <h1>Double Rare Collectibles</h1>
      <p>We sell sealed Pokémon cards and singles at local card shows.</p>

      <section>
        <div className="store-home-heading">
          <h2>{next && next.start < today ? "In progress" : "Next Show"}</h2>
          <a href="/shows" onClick={follow}>View All Shows</a>
        </div>
        {calendar.loading || calendar.failed ? <ShowStatus calendar={calendar} /> : next ? (
          <div className="store-next-show">
            <p className="store-home-preview">{next.start.slice(0, 4)}</p>
            <ul role="list">
              <ShowRow show={next} onOpen={follow} />
            </ul>
          </div>
        ) : <p>No upcoming shows have been published yet.</p>}
      </section>

      {featured.length > 0 && (
        <section>
          <div className="store-home-heading">
            <h2>Featured Products</h2>
            <a href="/inventory" onClick={follow}>View Inventory</a>
          </div>
          <ul className="store-grid">
            {featured.map(product => (
              <ProductCard key={product.slug} product={product} heading="h3" onOpen={follow} />
            ))}
          </ul>
        </section>
      )}

      {categories.length > 0 && (
        <section>
          <h2>Browse Inventory</h2>
          <nav aria-label="Inventory categories">
            {categories.map(type => (
              <a key={type} href={"/inventory?" + new URLSearchParams({ type })} onClick={follow}>
                {categoryLabel(type)}
              </a>
            ))}
          </nav>
        </section>
      )}
    </div>
  );
}
