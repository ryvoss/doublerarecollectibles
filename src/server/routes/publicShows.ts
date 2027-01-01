import { Router } from "express";
import type { RequestHandler } from "express";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { publicOccurrence, chicagoDay, type PublicShows } from "../../shared/publicShows";
import { publicApiLimiter } from "../security/httpSecurity";

const select = {
  id: true, publicName: true, visitDate: true, endDate: true, eventHours: true,
  venue: true, address: true, admission: true, officialUrl: true, boothInfo: true, publicNote: true,
} satisfies Prisma.ShowVisitSelect;

export function createPublicShowsRouter(db: Pick<PrismaClient, "showVisit">, limiter: RequestHandler = publicApiLimiter) {
  const router = Router({ strict: true, caseSensitive: true });
  router.use((req, res, next) => {
    if (!/^\/shows(?:\/|$)/.test(req.path)) return next("router");
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
    next();
  });
  router.use("/shows", limiter);
  router.use(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return res.set("Allow", "GET, HEAD").status(405).end();
    const list = req.path === "/shows";
    const id = Number(/^\/shows\/visit-([1-9]\d{0,9})$/.exec(req.path)?.[1]);
    if (!list && (!Number.isInteger(id) || id > 2147483647)) return res.status(404).end();
    try {
      const today = new Date(chicagoDay(new Date()));
      const rows = await db.showVisit.findMany({
        where: {
          publicVisible: true, publicName: { not: null },
          ...(list ? { OR: [{ visitDate: { gte: today } }, { endDate: { gte: today } }] } : { id }),
        },
        select, orderBy: [{ visitDate: "asc" }, { publicName: "asc" }, { id: "asc" }],
      });
      const shows = rows.filter(row => row.publicName?.trim()).map(publicOccurrence);
      if (list) return res.json({ shows } satisfies PublicShows);
      if (!shows.length) return res.status(404).end();
      return res.json(shows[0]);
    } catch {
      return res.status(503).json({ error: "Show information unavailable." });
    }
  });
  return router;
}
