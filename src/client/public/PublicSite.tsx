import { useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import HomePage from "./HomePage";
import InventoryPage from "./InventoryPage";
import ProductPage from "./ProductPage";
import { usePublicInventory } from "./usePublicInventory";
import ShowsPage from "./ShowsPage";
import ShowDetailPage from "./ShowDetailPage";
import { usePublicShows } from "./usePublicShows";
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
  const productDetail = pathname.startsWith("/inventory/");
  const showDetail = pathname.startsWith("/shows/");
  const detail = productDetail || showDetail;
  const { products, loading, failed, retry } = usePublicInventory(pathname);
  const product = productDetail ? products[0] : undefined;
  const calendar = usePublicShows(pathname);
  const { show, today } = calendar;
  const parent = showDetail ? "/shows" : productDetail ? "/inventory" : pathname;
  const page = pages.find(item => item.path === parent) ?? pages[0]!;
  const productTitle = failed ? "Product unavailable" : loading ? "Loading product" : product?.name ?? "Product Not Found";
  const label = showDetail ? calendar.loading ? "Loading show" : calendar.failed ? "Show unavailable" : show?.name ?? "Show Not Found" : productDetail ? productTitle : page.label;
  const Page = page.component;
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname + search);

  useLayoutEffect(() => {
    document.title = page.path === "/" ? "Double Rare Collectibles" : label + " | Double Rare Collectibles";
    const url = pathname + search;
    const previous = previousPath.current;
    // Restoring a cold history entry needs the grid to exist before focusing a card or scrolling.
    if ((loading || calendar.loading) && !detail && typeof history.state?.storeScroll === "number") return;
    previousPath.current = url;
    if (previous === url) return;

    const saved = history.state;
    const changedPage = previous.split("?")[0] !== pathname;
    if (changedPage) {
      const origin = saved?.returnFocus ? document.getElementById(saved.returnFocus) : null;
      const back = detail ? main.current?.querySelector<HTMLAnchorElement>(".store-back") : null;
      (origin ?? back ?? main.current)?.focus({ preventScroll: true });
    }
    // Filter edits stay in place. History traversal can restore a prior filtered grid.
    if (changedPage || typeof saved?.storeScroll === "number") {
      window.scrollTo(0, saved?.storeScroll ?? 0);
    }
  }, [calendar.loading, detail, label, loading, page, pathname, search]);

  function navigate(path: string, replace = false) {
    if (path === pathname) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    if (!replace && path !== location.pathname + location.search + location.hash) {
      // Save the outgoing entry before the root router pushes a new one.
      let returnFocus = history.state?.returnFocus;
      if (pathname === "/inventory" && path.startsWith("/inventory/")) {
        returnFocus = "product-" + path.slice("/inventory/".length);
      } else if (pathname === "/shows" && path.startsWith("/shows/")) {
        returnFocus = "show-" + path.slice("/shows/".length);
      } else if (returnFocus) {
        const bounds = document.getElementById(returnFocus)?.getBoundingClientRect();
        if (!bounds || bounds.bottom <= 0 || bounds.top >= window.innerHeight) returnFocus = null;
      }
      history.replaceState({ ...history.state, storeScroll: window.scrollY, returnFocus }, "");
    }
    onNavigate(path, replace);
  }

  return (
    <div className="public-site">
      <PublicHeader key={pathname} page={page} onNavigate={navigate} />
      <main ref={main} tabIndex={-1} aria-label={label}>
        {showDetail ? (
          <ShowDetailPage calendar={calendar} show={show} today={today} onNavigate={navigate} />
        ) : productDetail ? (
          <ProductPage key={pathname} product={product} onNavigate={navigate}
            loading={loading} failed={failed} retry={retry} />
        ) : (
          <>
            {page.path === "/inventory" && (loading || failed) ? (
              <div className="store-inventory"><h1>Inventory</h1></div>
            ) : (
              <Page calendar={calendar} products={products} search={search} onNavigate={navigate} />
            )}
            {loading && <p role="status">Loading inventory...</p>}
            {failed && (
              <p role="alert" className="store-inventory-alert">
                Inventory is temporarily unavailable. <button type="button" onClick={retry}>Try again</button>
              </p>
            )}
          </>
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
