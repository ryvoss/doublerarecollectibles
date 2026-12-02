import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { ADMIN_AUTH_LOST_EVENT } from "../adminFetch";
import type { BusinessResource } from "../businessRefresh";
import { clearAdminQueries, createAdminQueryClient, invalidateAdminQueries, retireAdminQueries } from "./queryClient";

export default function AdminQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createAdminQueryClient);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    const clear = () => {
      active = false;
      retireAdminQueries(client);
    };
    const changed = (event: Event) => {
      if (!active) return;
      const detail: unknown = (event as CustomEvent).detail;
      void invalidateAdminQueries(client, Array.isArray(detail) ? detail as BusinessResource[] : undefined);
    };
    window.addEventListener(ADMIN_AUTH_LOST_EVENT, clear);
    window.addEventListener("business-data-changed", changed);
    return () => {
      window.removeEventListener(ADMIN_AUTH_LOST_EVENT, clear);
      window.removeEventListener("business-data-changed", changed);
      active = false;
      mounted.current = false;
      clearAdminQueries(client);
      // Strict Mode replays effect setup on the same instance in development.
      queueMicrotask(() => { if (!mounted.current) retireAdminQueries(client); });
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
