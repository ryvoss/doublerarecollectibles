import { QueryClient, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { chicagoDay, upcomingSchedule, type StorefrontShow } from "./showSchedule";
import type { PublicShows } from "../../shared/publicShows";

export function usePublicShows(pathname: string) {
  const [client] = useState(() => new QueryClient());
  useEffect(() => {
    client.mount();
    return () => client.unmount();
  }, [client]);
  const detail = pathname.startsWith("/shows/");
  const slug = detail ? pathname.slice(7) : "";
  const endpoint = "/api/public/shows" + (detail ? "/" + slug : "");
  const today = chicagoDay(new Date());
  const query = useQuery({
    queryKey: [endpoint, today],
    enabled: detail || pathname === "/" || pathname === "/shows",
    retry: false, networkMode: "always", refetchInterval: 30_000, refetchOnWindowFocus: "always",
    gcTime: detail ? 0 : 300_000,
    queryFn: async (): Promise<StorefrontShow[]> => {
      if (detail && !/^[a-z0-9-]{1,120}$/.test(slug)) return [];
      const response = await fetch(endpoint, { credentials: "omit", redirect: "error", cache: "no-store" });
      if (detail && response.status === 404) {
        client.setQueryData<StorefrontShow[]>(["/api/public/shows", today], rows => rows?.filter(row => row.slug !== slug));
        return [];
      }
      if (!response.ok) throw new Error("Shows unavailable");
      const rows: StorefrontShow[] = detail ? [await response.json()] : (await response.json() as PublicShows).shows;
      if (rows.some(row => !row.name?.trim() || !/^[a-z0-9-]{1,120}$/.test(row.slug) ||
          (detail && row.slug !== slug) || !Number.isFinite(Date.parse(row.start)) ||
          (row.end && (!Number.isFinite(Date.parse(row.end)) || row.end < row.start)))) {
        throw new Error("Invalid show");
      }
      // Reflect edits on Back without making the rest of the calendar look fresher.
      const occurrence = rows[0];
      if (detail && occurrence) {
        const key = ["/api/public/shows", today];
        const list = client.getQueryState<StorefrontShow[]>(key);
        if (list?.data) {
          const others = list.data.filter(item => item.slug !== slug);
          if ((occurrence.end ?? occurrence.start) >= today) others.push(occurrence);
          client.setQueryData(key, others, { updatedAt: list.dataUpdatedAt });
        }
      }
      return rows;
    },
  }, client);
  const rows = query.isError ? [] : query.data ?? [];
  return { today, ...upcomingSchedule(rows, today), show: detail ? rows[0] : undefined,
    loading: query.isLoading, failed: query.isError, retry: query.refetch };
}

export type Calendar = ReturnType<typeof usePublicShows>;

export function ShowStatus({ calendar }: { calendar: Calendar }) {
  if (calendar.loading) return <p role="status">Loading shows...</p>;
  if (calendar.failed) return <p role="alert" className="store-inventory-alert">
    Shows are temporarily unavailable. <button type="button" onClick={() => void calendar.retry()}>Try again</button>
  </p>;
  return null;
}
