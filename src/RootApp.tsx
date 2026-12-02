import { lazy, Suspense, useEffect, useRef, useState } from "react";
import PublicSite from "./client/public/PublicSite";
import AdminLoginPage from "./client/pages/AdminLoginPage";
import {
  ADMIN_AUTH_LOST_EVENT,
  clearAdminCsrfToken,
  endAdminSession,
} from "./client/adminFetch";

type AdminSession = { authenticated: boolean; user?: { id: number }; cacheScope?: string };

function sessionIdentity(session: AdminSession) {
  return session.user ? `${session.user.id}:${session.cacheScope ?? ""}` : undefined;
}

const AdminApp = lazy(() => import("./App"));

function normalizePath(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }

  return pathname;
}

function RootApp() {
  const [locationPath, setPathname] = useState(() =>
    normalizePath(window.location.pathname) + window.location.search,
  );
  const pathname = locationPath.split("?")[0]!;
  const search = locationPath.includes("?") ? locationPath.slice(locationPath.indexOf("?")) : "";
  const [adminAuth, setAdminAuth] = useState<"checking" | "authenticated" | "unauthenticated">("checking");
  const [adminAuthInvalidated, setAdminAuthInvalidated] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const identity = useRef<string | undefined>(undefined);
  const verifiedRedirect = useRef(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const adminPath = pathname === "/admin" || pathname.startsWith("/admin/");

  useEffect(() => {
    function handlePopState() {
      setPathname(normalizePath(window.location.pathname) + window.location.search);
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    function handleAdminAuthLost() {
      identity.current = undefined;
      verifiedRedirect.current = false;
      setSessionRevision(value => value + 1);
      clearAdminCsrfToken();
      setAdminAuthInvalidated(true);
      setAdminAuth("unauthenticated");
      setAuthError(null);
      if (window.location.pathname !== "/admin/login") {
        window.history.replaceState({}, "", "/admin/login");
      }
      setPathname("/admin/login");
    }

    window.addEventListener(ADMIN_AUTH_LOST_EVENT, handleAdminAuthLost);
    return () => window.removeEventListener(ADMIN_AUTH_LOST_EVENT, handleAdminAuthLost);
  }, []);

  useEffect(() => {
    if (adminPath) {
      document.title = "Admin | Double Rare Collectibles";
    }
  }, [adminPath]);

  useEffect(() => {
    if (!adminPath || adminAuthInvalidated) return;
    if (pathname === "/admin" && verifiedRedirect.current) {
      verifiedRedirect.current = false;
      return;
    }
    const controller = new AbortController();
    setAdminAuth("checking");
    setAuthError(null);

    void fetch("/api/auth/session", {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("Admin authentication is unavailable.");
      return response.json() as Promise<AdminSession>;
    }).then((session) => {
      if (controller.signal.aborted) return;
      if (session.authenticated) {
        identity.current = sessionIdentity(session);
        setAdminAuth("authenticated");
        if (pathname === "/admin/login") {
          verifiedRedirect.current = true;
          window.history.replaceState({}, "", "/admin");
          setPathname("/admin");
        }
        return;
      }

      clearAdminCsrfToken();
      setAdminAuth("unauthenticated");
      if (pathname !== "/admin/login") {
        window.history.replaceState({}, "", "/admin/login");
        setPathname("/admin/login");
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      clearAdminCsrfToken();
      setAdminAuth("unauthenticated");
      setAuthError(error instanceof Error ? error.message : "Admin authentication is unavailable.");
      if (pathname !== "/admin/login") {
        window.history.replaceState({}, "", "/admin/login");
        setPathname("/admin/login");
      }
    });

    return () => controller.abort();
  }, [adminAuthInvalidated, adminPath, pathname]);

  // Recheck after returning to an authenticated tab, where a different login
  // could have replaced the shared cookie. Ordinary page navigation stays local.
  useEffect(() => {
    if (!adminPath || adminAuth !== "authenticated") return;
    const controller = new AbortController();
    let lastCheck = 0;
    const checkIdentity = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible" || now - lastCheck < 30_000) return;
      lastCheck = now;
      void fetch("/api/auth/session", { cache: "no-store", signal: controller.signal })
        .then(async response => {
          if (response.status === 401 && !controller.signal.aborted) endAdminSession();
          if (!response.ok) return;
          const session = await response.json() as AdminSession;
          if (controller.signal.aborted) return;
          if (!session.authenticated) {
            endAdminSession();
          } else if (sessionIdentity(session) !== identity.current) {
            clearAdminCsrfToken();
            identity.current = sessionIdentity(session);
            setSessionRevision(value => value + 1);
          }
        }).catch(() => { /* Preserve the existing session through a transient network failure. */ });
    };
    window.addEventListener("focus", checkIdentity);
    document.addEventListener("visibilitychange", checkIdentity);
    return () => {
      controller.abort();
      window.removeEventListener("focus", checkIdentity);
      document.removeEventListener("visibilitychange", checkIdentity);
    };
  }, [adminAuth, adminPath]);

  function navigate(nextPath: string) {
    const target = new URL(nextPath, window.location.origin);
    if (target.origin !== window.location.origin) return;
    const normalizedPath = normalizePath(target.pathname) + target.search;

    if (normalizedPath === locationPath) {
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    window.history.pushState({}, "", normalizedPath);
    setPathname(normalizedPath);
  }

  // Admin page selection remains managed by the established admin shell.
  // Keeping this boundary here prevents public pages from mounting admin data requests.
  if (adminPath) {
    if (adminAuth === "checking") {
      return <div className="route-loading">Checking admin access…</div>;
    }
    if (adminAuth !== "authenticated") {
      return (
        <AdminLoginPage
          initialError={authError}
          onAuthenticated={session => {
            identity.current = sessionIdentity(session);
            verifiedRedirect.current = true;
            setSessionRevision(value => value + 1);
            setAdminAuthInvalidated(false);
            setAdminAuth("authenticated");
            window.history.replaceState({}, "", "/admin");
            setPathname("/admin");
          }}
        />
      );
    }
    return (
      <Suspense fallback={<div className="route-loading">Loading Double Rare…</div>}>
        <AdminApp key={sessionRevision} />
      </Suspense>
    );
  }

  return <PublicSite pathname={pathname} search={search} onNavigate={navigate} />;
}

export default RootApp;
