import type { Application, RequestHandler, Router } from "express";

export type ApiRouters = {
  accounting?: Router;
  auth: Router;
  funds: Router;
  inventory: Router;
  orders: Router;
  packPools: Router;
  products: Router;
  media: Router;
  reports: Router;
  sales: Router;
  shows: Router;
  site: Router;
  whatIfScenarios: Router;
};

// Mount before session deserialization so retired URLs never load an account.
export function blockRetiredStorefront(app: Application, noStore: RequestHandler) {
  app.use("/api/public", noStore, (req, res, next) => {
    if (/^\/(?:site|inventory|editorial|news|contact)(?:\/|$)/i.test(req.path)) {
      res.status(404).end();
      return;
    }
    next();
  });
}

export function mountApiRoutes(
  app: Application,
  routers: ApiRouters,
  adminGuard: RequestHandler,
  security: {
    authenticatedApiLimiter: RequestHandler;
    csrfProtection: RequestHandler;
    noStore: RequestHandler;
    originProtection: RequestHandler;
    publicApiLimiter: RequestHandler;
    publicImageLimiter: RequestHandler;
  },
) {
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      message: "Double Rare Collectibles API is running",
    });
  });

  app.use("/api/public/product-images", security.publicImageLimiter);
  app.use("/api/public/site-assets", security.publicImageLimiter);
  app.use("/api/public", security.publicApiLimiter);
  app.use("/api/auth", security.noStore);
  app.use("/api/auth", routers.auth);

  // Every API below is private business functionality. Apply no-store first
  // so authentication failures cannot be cached either.
  app.use("/api", security.noStore);
  app.use("/api", adminGuard);
  app.use("/api", security.authenticatedApiLimiter);
  app.use("/api", security.originProtection);
  app.use("/api", security.csrfProtection);
  app.use("/api/public", routers.media);
  app.use("/api/products", routers.products);
  app.use("/api/orders", routers.orders);
  app.use("/api/inventory", routers.inventory);
  app.use("/api/sales", routers.sales);
  app.use("/api/shows", routers.shows);
  if (routers.accounting) app.use("/api/accounting", routers.accounting);
  app.use("/api/funds", routers.funds);
  app.use("/api/reports", routers.reports);
  app.use("/api/what-if-scenarios", routers.whatIfScenarios);
  app.use("/api/site", routers.site);
  app.use("/api/pack-pools", routers.packPools);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });
}
