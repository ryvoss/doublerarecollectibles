import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import HomePage from "./HomePage";
import InventoryPage from "./InventoryPage";
import ProductPage from "./ProductPage";
import { products } from "./inventoryFixtures";
import ShowsPage from "./ShowsPage";
import "./PublicSite.css";

const pages = [
  { path: "/", label: "Home", component: HomePage },
  { path: "/inventory", label: "Inventory", component: InventoryPage },
  { path: "/shows", label: "Shows", component: ShowsPage },
];

type PublicSiteProps = {
  pathname: string;
  search: string;
  onNavigate: (path: string, replace?: boolean) => void;
};

export default function PublicSite({ pathname, search, onNavigate }: PublicSiteProps) {
  const detail = pathname.startsWith("/inventory/");
  const product = detail ? products.find(item => pathname === "/inventory/" + item.slug) : undefined;
  const page = pages.find(item => item.path === (detail ? "/inventory" : pathname)) ?? pages[0]!;
  const label = detail ? product?.name ?? "Product Not Found" : page.label;
  const Page = page.component;
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    document.title = page.path === "/" ? "Double Rare Collectibles" : label + " | Double Rare Collectibles";
    if (previousPath.current !== pathname) {
      const previous = previousPath.current;
      previousPath.current = pathname;
      // A direct detail link has no saved grid. Focusing its card can strand keyboard users below the fold.
      const returning = pathname === "/inventory" && previous.startsWith("/inventory/")
        && typeof history.state?.inventoryScroll === "number";
      const card = returning ? document.getElementById("product-" + previous.slice("/inventory/".length)) : null;
      const back = detail ? main.current?.querySelector<HTMLAnchorElement>(".store-back") : null;
      (card ?? back ?? main.current)?.focus({ preventScroll: true });
      window.scrollTo(0, pathname === "/inventory" ? history.state?.inventoryScroll ?? 0 : 0);
    }
  }, [detail, label, page, pathname]);

  function navigate(path: string) {
    if (path === pathname) main.current?.focus();
    onNavigate(path);
  }

  return (
    <div className="public-site">
      <PublicHeader key={pathname} page={page} onNavigate={navigate} />
      <main ref={main} tabIndex={-1} aria-label={label}>
        {detail ? (
          <ProductPage key={pathname} product={product} onNavigate={onNavigate} />
        ) : (
          <Page search={search} onNavigate={onNavigate} />
        )}
      </main>
    </div>
  );
}

function PublicHeader({ page, onNavigate }: { page: typeof pages[number]; onNavigate: (path: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setExpanded(false);
    onNavigate(event.currentTarget.pathname);
  }

  return (
    <header
      className="public-header"
      onKeyDown={event => {
        if (expanded && event.key === "Escape") {
          setExpanded(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="public-header-inner">
        <a className="public-brand" href="/" onClick={follow}>
          <img src="/favicon.svg" alt="" width="40" height="40" />
          <strong>DOUBLE RARE <span>COLLECTIBLES</span></strong>
        </a>
        <button
          ref={toggle}
          type="button"
          className="public-menu-toggle"
          aria-label="Menu"
          aria-controls="public-navigation"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <nav id="public-navigation" aria-label="Primary">
          {pages.map(item => (
            <a
              key={item.path}
              href={item.path}
              onClick={follow}
              aria-current={item === page ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
