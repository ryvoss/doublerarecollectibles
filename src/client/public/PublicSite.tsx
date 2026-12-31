import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import HomePage from "./HomePage";
import InventoryPage from "./InventoryPage";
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
  const page = pages.find(item => item.path === pathname) ?? pages[0]!;
  const Page = page.component;
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    document.title = page.path === "/" ? "Double Rare Collectibles" : page.label + " | Double Rare Collectibles";
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      main.current?.focus();
    }
  }, [page, pathname]);

  function navigate(path: string) {
    if (path === pathname) main.current?.focus();
    onNavigate(path);
  }

  return (
    <div className="public-site">
      <PublicHeader key={pathname} page={page} onNavigate={navigate} />
      <main ref={main} tabIndex={-1} aria-label={page.label}>
        <Page search={search} onNavigate={onNavigate} />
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
