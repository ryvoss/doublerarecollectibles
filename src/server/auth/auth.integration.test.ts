import { createPublicCatalogRouter } from "../routes/publicCatalog";
import { createAdminMediaRouter } from "../routes/adminMedia";
import { createBusinessIntelligenceHandler } from "../reporting/businessIntelligenceHandler";
import { createAccountingRouter } from "../routes/accounting";
import { expenseTestDatabase } from "../services/businessExpenseTestDatabase";
import { createReinvestmentHandler } from "../reporting/reinvestmentHandler";
import { createReorderPointRouter } from "../routes/reorderPoint";
import { createOrderWhatIfRouter } from "../routes/orderWhatIfScenarios";
import { orderWhatIfTestDatabase } from "../routes/orderWhatIfTestDatabase";
import { createStorefrontContentRouter } from "../routes/storefrontContent";
import { createShowSaleCorrectionsRouter } from "../routes/showSaleCorrections";
import { SaleCorrectionError } from "../services/showSaleCorrections";
import type { PrismaClient } from "../../generated/prisma/client";
import assert from "node:assert/strict";
import { before, test } from "node:test";
import type { Request, Response } from "express";
import express, { Router } from "express";
import session from "express-session";
import request from "supertest";
import { sessionCookieName, sessionCookieOptions } from "./config";
import { requireAdmin, requireAdminPage } from "./authorization";
import { hashAdminPassword } from "./credentials";
import { createAdminPassport, type AdminAuthenticationRecord } from "./passportFactory";
import { createAuthRouter } from "../routes/auth";
import { blockRetiredStorefront, mountApiRoutes } from "../routes/mountApiRoutes";
import { requireValidCsrf } from "../security/csrf";
import {
  authenticatedApiLimiter,
  createSameOriginWriteProtection,
  noStore,
  permissionsPolicy,
  publicApiLimiter,
  publicImageLimiter,
  securityHeaders,
} from "../security/httpSecurity";
import { safeErrorHandler } from "../security/errorHandler";
import { developmentErrorDetails } from "../security/logging";

const username = "security-integration-admin";
const password = "test-only-password-phrase";
const testOrigin = "http://localhost:3003";
let admin: AdminAuthenticationRecord | null = null;
let productMutationCount = 0;
let contentMutationCount = 0;

const testPassport = createAdminPassport({
  findById: async (id) => admin?.id === id ? admin : null,
  findByUsername: async (candidate) => admin?.username === candidate ? admin : null,
});
const originProtection = createSameOriginWriteProtection(new Set([testOrigin]));
const app = express();
app.disable("x-powered-by");
app.use(securityHeaders(true));
app.use(permissionsPolicy);
blockRetiredStorefront(app, noStore);
app.use("/api/public", createPublicCatalogRouter(async () => [], {
  async readProductImage() { throw new Error("No image assigned"); },
}));
app.use(express.json({ limit: "256kb", strict: true }));
app.use(session({
  name: sessionCookieName(false),
  secret: "integration-test-session-secret-at-least-32-characters",
  cookie: sessionCookieOptions(false),
  resave: false,
  saveUninitialized: false,
}));
app.use(testPassport.initialize());
app.use(testPassport.session());

function readableRouter(path = "/") {
  const router = Router();
  router.get(path, (_req, res) => res.json([]));
  return router;
}

const siteContentRouter = readableRouter();
siteContentRouter.use("/content", createStorefrontContentRouter({
  read: async () => ({ categories: [], news: [], announcements: [] }),
  save: async () => { contentMutationCount += 1; },
  remove: async () => { contentMutationCount += 1; },
}));

let reorderUpdates = 0;
const inventoryRouter = readableRouter();
inventoryRouter.use(createReorderPointRouter(async (id) => { reorderUpdates += 1; return id === 1; }));

const reportsRouter = readableRouter("/business-position");
let intelligenceReads = 0;
reportsRouter.get("/business-intelligence", createBusinessIntelligenceHandler(async () => {
  intelligenceReads++;
  throw new Error("SENSITIVE_TEST_FINANCIAL_FAILURE");
}));
let investmentReads = 0;
reportsRouter.get("/reinvestment", createReinvestmentHandler(async horizon => { investmentReads += 1; return { asOf: "2026-11-22", currentFrom: "2026-10-24", previousFrom: "2026-08-25", horizon, items: [], topOpportunities: [] }; }));
reportsRouter.get("/explode", () => {
  throw new Error("postgresql://secret-user:secret-password@private-host/private-db");
});
const productsRouter = readableRouter();
let saleCorrectionAttempts = 0;
const salesRouter = readableRouter();
salesRouter.use(createShowSaleCorrectionsRouter({
  $transaction: async () => {
    saleCorrectionAttempts += 1;
    throw new SaleCorrectionError("This sale cannot be edited because the Show has been finalized.");
  },
} as unknown as Pick<PrismaClient, "$transaction" | "sale">));
productsRouter.post("/", (_req, res) => {
  productMutationCount += 1;
  res.status(201).json({ id: productMutationCount });
});

const orderPlanningStore = orderWhatIfTestDatabase();
const whatIfRouter = readableRouter();
whatIfRouter.use("/orders", createOrderWhatIfRouter(orderPlanningStore.database));

const accountingStore = expenseTestDatabase();
let mediaReads = 0;
async function readFixture() {
  mediaReads++;
  return { data: Buffer.from("fixture"), mimeType: "image/png" };
}
const media = createAdminMediaRouter({
  hasProductImage: async (id, key) => id === 7 && key === "products/7/image.png",
  hasSiteAsset: async (type, key) => type === "PRIMARY_LOGO" && key === "site-assets/primary-logo/image.png",
  readProductImage: readFixture,
  readSiteAsset: readFixture,
});
mountApiRoutes(app, {
  accounting: createAccountingRouter(accountingStore.db),
  auth: createAuthRouter({
    adminPassport: testPassport,
    production: false,
    csrfProtection: requireValidCsrf,
    originProtection,
  }),
  funds: readableRouter("/summary"),
  inventory: inventoryRouter,
  orders: readableRouter(),
  packPools: readableRouter(),
  products: productsRouter,
  media,
  reports: reportsRouter,
  sales: salesRouter,
  shows: readableRouter(),
  site: siteContentRouter,
  whatIfScenarios: whatIfRouter,
}, requireAdmin, {
  authenticatedApiLimiter,
  csrfProtection: requireValidCsrf,
  noStore,
  originProtection,
  publicApiLimiter,
  publicImageLimiter,
});
app.use("/admin", noStore, requireAdminPage);
app.use(safeErrorHandler);

before(async () => {
  admin = {
    id: 1,
    username,
    passwordHash: await hashAdminPassword(password),
    role: "ADMIN",
    active: true,
  };
});

async function login(agent: ReturnType<typeof request.agent>) {
  return agent.post("/api/auth/login").set("Origin", testOrigin)
    .send({ username: username.toUpperCase(), password }).expect(200);
}

async function csrf(agent: ReturnType<typeof request.agent>) {
  const response = await agent.get("/api/auth/csrf").expect(200);
  assert.equal(typeof response.body.csrfToken, "string");
  return response.body.csrfToken as string;
}

test("anonymous catalog is isolated from admin sessions and protected resources", async () => {
  const response = await request(app).get("/api/public/catalog").expect(200, { products: [] })
    .expect("Cache-Control", /no-store/).expect("RateLimit", /240/);
  assert.equal(response.headers["set-cookie"], undefined);
  await request(app).get("/api/public/catalog-images/demo/" + "1".repeat(64) + ".webp")
    .expect(404).expect("RateLimit", /600/);
  await request(app).get("/api/products/public-listings").expect(401);
  await request(app).get("/api/public/catalogue").expect(401);
  await request(app).get("/api/public/catalog-images").expect(404);
  await request(app).patch("/api/public/catalog").expect(405);
});

test("retired storefront requests end before sessions, queries and mail", async () => {
  await request(app).get("/api/health").expect(200);
  const agent = request.agent(app);
  await login(agent);
  for (const client of [agent, request(app)]) {
    for (const path of ["site", "inventory", "editorial", "news?page=2", "news/story", "contact/"]) {
      const url = "/api/public/" + path;
      await client.get(url).expect(404, "").expect("Cache-Control", /no-store/);
      await client.head(url).expect(404).expect("Cache-Control", /no-store/);
    }
    await client.post("/api/public/contact").set("Origin", testOrigin).send({}).expect(404, "").expect("Cache-Control", /no-store/);
  }
});

test("admin media requires a current session even on HEAD", async () => {
  const agent = request.agent(app);
  const before = mediaReads;
  for (const path of ["/api/public/product-images/7/image.png", "/api/public/site-assets/primary-logo/image.png"]) {
    await request(app).get(path).expect(401).expect("Cache-Control", /no-store/);
    await request(app).head(path).expect(401);
  }
  assert.equal(mediaReads, before);
  const nonAdmin = express();
  nonAdmin.use((req, _res, next) => {
    Object.assign(req, { isAuthenticated: () => true, user: { role: "VIEWER" } });
    next();
  });
  nonAdmin.use("/api/public", noStore, requireAdmin, media);
  await request(nonAdmin).get("/api/public/product-images/7/image.png").expect(403);
  await request(nonAdmin).get("/api/public/site-assets/primary-logo/image.png").expect(403);
  assert.equal(mediaReads, before);
  await login(agent);
  for (const path of ["/api/public/product-images/7/image.png", "/api/public/site-assets/primary-logo/image.png"]) {
    await agent.get(path).expect(200).expect("Cache-Control", "private, no-store").expect("Content-Type", "image/png");
    await agent.head(path).expect(200);
  }
  await agent.get("/api/public/product-images/7/removed.png").expect(404);
  await agent.get("/api/public/site-assets/constructor/image.png").expect(404);
  assert.equal(mediaReads, before + 4);
  const token = await csrf(agent);
  await agent.post("/api/auth/logout").set("Origin", testOrigin).set("X-CSRF-Token", token).expect(204);
  await agent.get("/api/public/product-images/7/image.png").expect(401);
  assert.equal(mediaReads, before + 4);
});

test("every internal router rejects unauthenticated requests", async () => {
  const paths = [
    "/api/products", "/api/orders", "/api/inventory", "/api/sales", "/api/shows",
    "/api/funds/summary", "/api/reports/business-position", "/api/what-if-scenarios",
    "/api/site", "/api/pack-pools",
  ];
  for (const path of paths) {
    const response = await request(app).get(path).expect(401);
    assert.match(response.headers["cache-control"], /no-store/);
  }
});

test("unauthenticated writes cannot reach business handlers or mutate data", async () => {
  const beforeCount = productMutationCount;
  const response = await request(app).post("/api/products").send({}).expect(401);
  assert.match(response.headers["cache-control"], /no-store/);
  assert.equal(productMutationCount, beforeCount);
  await request(app).post("/api/orders/1/receive").send({ lines: [] }).expect(401);
  await request(app).post("/api/orders/1/correction-preview").send({}).expect(401);
  await request(app).post("/api/orders/1/corrections").send({}).expect(401);
  await request(app).put("/api/products/7/image").set("Content-Type", "image/png").send(Buffer.from("image")).expect(401);
});

test("unauthenticated admin pages redirect to login and are not cached", async () => {
  const response = await request(app).get("/admin").expect(302);
  assert.equal(response.headers.location, "/admin/login");
  assert.match(response.headers["cache-control"], /no-store/);
});

test("Show sale PATCH/DELETE inherit ADMIN, CSRF, Origin and no-store protection", async () => {
  const body = { revision: "a".repeat(64), paymentMethod: "CASH", notes: null, lines: [{ productId: 1, quantity: 1, unitSalePrice: "10.00" }] };
  const beforeCount = saleCorrectionAttempts;
  const agent = request.agent(app);
  for (const method of ["patch", "delete"] as const) {
    const response = await request(app)[method]("/api/sales/1/correction").send(body).expect(401);
    assert.match(response.headers["cache-control"], /no-store/);
  }
  await login(agent);
  const token = await csrf(agent);
  for (const method of ["patch", "delete"] as const) {
    const data = method === "delete" ? { revision: body.revision } : body;
    await agent[method]("/api/sales/1/correction").set("Origin", testOrigin).send(data).expect(403);
    await agent[method]("/api/sales/1/correction").set("Origin", testOrigin).set("X-CSRF-Token", "invalid").send(data).expect(403);
    await agent[method]("/api/sales/1/correction").set("Origin", "https://attacker.invalid").set("X-CSRF-Token", token).send(data).expect(403);
  }
  assert.equal(saleCorrectionAttempts, beforeCount);
  for (const method of ["patch", "delete"] as const) {
    const response = await agent[method]("/api/sales/1/correction").set("Origin", testOrigin).set("X-CSRF-Token", token)
      .send(method === "delete" ? { revision: body.revision } : body).expect(409);
    assert.match(response.body.error, /Show has been finalized/);
    assert.match(response.headers["cache-control"], /no-store/);
  }
  assert.equal(saleCorrectionAttempts, beforeCount + 2);
});

test("ADMIN can read every protected router and responses are not cached", async () => {
  const agent = request.agent(app);
  await login(agent);
  const paths = [
    "/api/products", "/api/orders", "/api/inventory", "/api/sales", "/api/shows",
    "/api/funds/summary", "/api/reports/business-position", "/api/what-if-scenarios",
    "/api/site", "/api/pack-pools",
  ];
  for (const path of paths) {
    const response = await agent.get(path).expect(200);
    assert.match(response.headers["cache-control"], /no-store/);
  }
});

test("CSRF blocks missing, invalid, and cross-session tokens without mutation", async () => {
  const first = request.agent(app);
  const second = request.agent(app);
  await login(first);
  await login(second);
  const firstToken = await csrf(first);
  const beforeCount = productMutationCount;
  await first.post("/api/orders/1/receive").set("Origin", testOrigin).send({ lines: [] }).expect(403);
  await first.post("/api/orders/1/corrections").set("Origin", testOrigin).send({}).expect(403);
  await first.post("/api/products").set("Origin", testOrigin).send({}).expect(403);
  await first.put("/api/products/7/image").set("Origin", testOrigin).set("Content-Type", "image/png").send(Buffer.from("image")).expect(403);
  await first.post("/api/products").set("Origin", testOrigin).set("X-CSRF-Token", "invalid").send({}).expect(403);
  await second.post("/api/products").set("Origin", testOrigin).set("X-CSRF-Token", firstToken).send({}).expect(403);
  assert.equal(productMutationCount, beforeCount);
  await first.post("/api/products").set("Origin", testOrigin).set("X-CSRF-Token", firstToken).send({}).expect(201);
  assert.equal(productMutationCount, beforeCount + 1);
});

test("same-origin validation protects login and authenticated writes", async () => {
  await request(app).post("/api/auth/login").set("Origin", "https://attacker.invalid")
    .send({ username, password }).expect(403);
  const agent = request.agent(app);
  await login(agent);
  const token = await csrf(agent);
  const beforeCount = productMutationCount;
  await agent.post("/api/products").set("Origin", "https://attacker.invalid")
    .set("X-CSRF-Token", token).send({}).expect(403);
  assert.equal(productMutationCount, beforeCount);
});

test("ADMIN login grants access and CSRF-protected logout invalidates the session", async () => {
  const agent = request.agent(app);
  assert.equal((await agent.get("/api/auth/session").expect(200)).body.authenticated, false);
  const loginResponse = await login(agent);
  assert.equal(loginResponse.body.authenticated, true);
  assert.equal(loginResponse.body.user.role, "ADMIN");
  assert.match(loginResponse.body.cacheScope, /^[a-f\d-]{36}$/);
  const currentSession = await agent.get("/api/auth/session").expect(200);
  assert.equal(currentSession.body.cacheScope, loginResponse.body.cacheScope);
  assert.match(currentSession.headers["cache-control"], /no-store/);
  const cookies = loginResponse.headers["set-cookie"] as unknown as string[];
  assert.ok(cookies.some((cookie) => cookie.startsWith("drc_session=")));
  assert.ok(cookies.some((cookie) => cookie.includes("HttpOnly")));
  assert.ok(cookies.some((cookie) => cookie.includes("SameSite=Strict")));
  assert.ok(cookies.every((cookie) => !cookie.includes("Domain=")));
  const token = await csrf(agent);
  await agent.post("/api/auth/logout").set("Origin", testOrigin).set("X-CSRF-Token", token).expect(204);
  await agent.get("/api/orders").expect(401);
  const beforeCount = productMutationCount;
  await agent.post("/api/products").set("Origin", testOrigin).set("X-CSRF-Token", token).send({}).expect(401);
  assert.equal(productMutationCount, beforeCount);
  assert.equal((await agent.get("/api/auth/session").expect(200)).body.authenticated, false);
  const nextLogin = await login(agent);
  assert.notEqual(nextLogin.body.cacheScope, loginResponse.body.cacheScope);
});

test("security headers are present on public responses", async () => {
  const response = await request(app).get("/api/health").expect(200);
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.equal(response.headers["x-frame-options"], "DENY");
  assert.equal(response.headers["x-powered-by"], undefined);
  assert.match(response.headers["strict-transport-security"], /max-age=31536000/);
  assert.match(response.headers["content-security-policy"], /default-src 'self'/);
  assert.match(response.headers["permissions-policy"], /camera=\(\)/);
  assert.equal(response.headers["referrer-policy"], "strict-origin-when-cross-origin");
});

test("oversized and malformed JSON receive controlled errors", async () => {
  await request(app).post("/api/auth/login").set("Origin", testOrigin)
    .set("Content-Type", "application/json")
    .send(JSON.stringify({ username, password: "x".repeat(300_000) }))
    .expect(413, { error: "Request body is too large" });
  await request(app).post("/api/auth/login").set("Origin", testOrigin)
    .set("Content-Type", "application/json").send("{\"username\":")
    .expect(400, { error: "Malformed JSON request body" });
});

test("unexpected production errors do not leak infrastructure details", async () => {
  const agent = request.agent(app);
  await login(agent);
  const originalConsoleError = console.error;
  console.error = () => undefined;
  let response: request.Response;
  try {
    response = await agent.get("/api/reports/explode").expect(500);
  } finally {
    console.error = originalConsoleError;
  }
  assert.deepEqual(response.body, { error: "Internal server error" });
  assert.doesNotMatch(JSON.stringify(response.body), /secret|postgresql|private-host/i);
});

test("route-level diagnostic details are suppressed in production", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.deepEqual(developmentErrorDetails(new Error("private schema and hostname")), {});
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("the production cookie uses the required host-only security settings", () => {
  assert.equal(sessionCookieName(true), "__Host-drc_session");
  assert.deepEqual(sessionCookieOptions(true), {
    httpOnly: true, maxAge: 12 * 60 * 60 * 1000, path: "/", sameSite: "strict", secure: true,
  });
});

test("authenticated users without ADMIN role receive 403", () => {
  const req = { isAuthenticated: () => true, user: { id: 999, username: "not-admin", role: "VIEWER" } } as unknown as Request;
  let statusCode = 200;
  let nextCalled = false;
  const res = {
    status(code: number) { statusCode = code; return this; },
    json() { return this; },
  } as unknown as Response;
  requireAdmin(req, res, () => { nextCalled = true; });
  assert.equal(statusCode, 403);
  assert.equal(nextCalled, false);
});

test("Storefront content routes inherit ADMIN, CSRF, Origin, and no-store boundaries", async () => {
  const category = { name: "Boxes", slug: "boxes", visible: false, sortOrder: 0, productIds: [] };
  const beforeWrites = contentMutationCount;
  await request(app).get("/api/site/content").expect(401);
  for (const method of ["post", "put", "delete"] as const) {
    await request(app)[method](`/api/site/content/categories${method === "post" ? "" : "/1"}`).set("Origin", testOrigin).send(category).expect(401);
  }
  const agent = request.agent(app); await login(agent);
  const token = await csrf(agent);
  const read = await agent.get("/api/site/content").expect(200);
  assert.match(read.headers["cache-control"], /no-store/);
  await agent.post("/api/site/content/categories").set("Origin", testOrigin).send(category).expect(403);
  await agent.post("/api/site/content/categories").set("Origin", "https://unexpected.example").set("x-csrf-token", token).send(category).expect(403);
  assert.equal(contentMutationCount, beforeWrites);
  await agent.post("/api/site/content/categories").set("Origin", testOrigin).set("x-csrf-token", token).send(category).expect(201);
  await agent.put("/api/site/content/categories/1").set("Origin", testOrigin).set("x-csrf-token", token).send({ ...category, visible: true }).expect(200);
  await agent.delete("/api/site/content/categories/1").set("Origin", testOrigin).set("x-csrf-token", token).expect(200);
  assert.equal(contentMutationCount, beforeWrites + 3);
});

test("purchasing amendments and credit funding inherit ADMIN, CSRF, Origin and no-store", async () => {
  const paths = ["/api/orders/1/amendment-preview", "/api/orders/1/amendments", "/api/orders/1/finalize", "/api/orders/1/supplier"];
  for (const path of paths) await request(app).post(path).send({}).expect(401);
  await request(app).get("/api/orders/supplier-credits").expect(401);
  const agent = request.agent(app); await login(agent); const token = await csrf(agent);
  for (const path of paths) {
    const response = await agent.post(path).set("Origin", testOrigin).send({}).expect(403);
    assert.match(response.headers["cache-control"], /no-store/);
    await agent.post(path).set("Origin", "https://attacker.invalid").set("X-CSRF-Token", token).send({}).expect(403);
  }
});

test("Order What-If requires ADMIN, CSRF and Origin and exposes no public endpoint", async () => {
  const path = "/api/what-if-scenarios/orders";
  const body = { name: "Plan", shippingCost: "80", tariffCost: "40", targetMargin: "15", lines: [{ description: "Gem 6", quantity: 20, totalProductCost: "600" }] };
  await request(app).get(path).expect(401); await request(app).post(path).send(body).expect(401);
  await request(app).patch(`${path}/1`).send(body).expect(401); await request(app).delete(`${path}/1`).send({}).expect(401);
  const agent = request.agent(app); await login(agent); const token = await csrf(agent);
  await agent.post(path).set("Origin", testOrigin).send(body).expect(403);
  await agent.post(path).set("Origin", "https://attacker.invalid").set("X-CSRF-Token", token).send(body).expect(403);
  const created = await agent.post(path).set("Origin", testOrigin).set("X-CSRF-Token", token).send(body).expect(201);
  assert.match(created.headers["cache-control"], /no-store/); assert.equal(created.body.results.expectedProfit, "120.00");
  for (const method of ["patch", "delete"] as const) await agent[method](`${path}/${created.body.id}`).set("Origin", testOrigin).send({}).expect(403);
  await agent.get("/api/public/what-if-scenarios/orders").expect(404);
  assert.equal(orderPlanningStore.writeCount(), 1);
});

test("reorder point writes inherit admin, origin, CSRF and no-store protection", async () => {
  const path = "/api/inventory/1/reorder-point";
  const before = reorderUpdates;
  const unauthorized = await request(app).patch(path).send({ reorderPoint: 4 }).expect(401);
  assert.match(unauthorized.headers["cache-control"], /no-store/);
  const agent = request.agent(app); await login(agent); const token = await csrf(agent);
  await agent.patch(path).set("Origin", testOrigin).send({ reorderPoint: 4 }).expect(403);
  await agent.patch(path).set("Origin", "https://attacker.invalid").set("X-CSRF-Token", token).send({ reorderPoint: 4 }).expect(403);
  assert.equal(reorderUpdates, before);
  for (const reorderPoint of [-1, 1.5, null, "10", 1000001]) {
    await agent.patch(path).set("Origin", testOrigin).set("X-CSRF-Token", token).send({ reorderPoint }).expect(400);
  }
  await agent.patch(path).set("Origin", testOrigin).set("X-CSRF-Token", token).send({ reorderPoint: 4, inventoryValue: 0 }).expect(400);
  assert.equal(reorderUpdates, before);
  const saved = await agent.patch(path).set("Origin", testOrigin).set("X-CSRF-Token", token).send({ reorderPoint: 0 }).expect(200);
  assert.deepEqual(saved.body, { productId: 1, reorderPoint: 0 }); assert.match(saved.headers["cache-control"], /no-store/);
  await agent.patch("/api/inventory/999/reorder-point").set("Origin", testOrigin).set("X-CSRF-Token", token).send({ reorderPoint: 4 }).expect(404);
});

test("reinvestment report is read-only, admin-only, no-store, and validates horizon", async () => {
  const before = investmentReads;
  const rejected = await request(app).get("/api/reports/reinvestment").expect(401);
  assert.match(rejected.headers["cache-control"], /no-store/); assert.equal(investmentReads, before);
  const agent = request.agent(app); await login(agent);
  for (const horizon of [30, 45, 60]) {
    const result = await agent.get(`/api/reports/reinvestment?horizon=${horizon}`).expect(200);
    assert.equal(result.body.horizon, horizon); assert.match(result.headers["cache-control"], /no-store/);
  }
  await agent.get("/api/reports/reinvestment?horizon=31").expect(400);
  await agent.get("/api/reports/reinvestment?from=2020-01-01").expect(400);
  const token = await csrf(agent);
  await agent.post("/api/reports/reinvestment").set("Origin", testOrigin).set("X-CSRF-Token", token).send({}).expect(404);
});

test("Accounting enforces authentication, origin and CSRF on expense writes",async()=>{
  await request(app).get("/api/accounting/ledger").expect(401);
  await request(app).post("/api/accounting/expenses").send({}).expect(401);
  const agent=request.agent(app);await login(agent);
  const body={date:"2026-11-23",description:"Hosting",category:"Software",amount:"20.00",paidFrom:"SINGLES_DIGITAL"};
  await agent.post("/api/accounting/expenses").set("Origin",testOrigin).send(body).expect(403);
  const token=await csrf(agent);
  await agent.post("/api/accounting/expenses").set("Origin","https://evil.example").set("X-CSRF-Token",token).send(body).expect(403);
  const created=await agent.post("/api/accounting/expenses").set("Origin",testOrigin).set("X-CSRF-Token",token).send(body).expect(201);
  assert.match(created.headers["cache-control"],/no-store/);assert.equal(accountingStore.postings.length,1);
  await agent.patch("/api/accounting/expenses/1").set("Origin",testOrigin).set("X-CSRF-Token",token).send({...body,amount:"25.00",version:1}).expect(200);
  await agent.delete("/api/accounting/expenses/1").set("Origin",testOrigin).set("X-CSRF-Token",token).send({version:2}).expect(200);
  assert.equal(accountingStore.postings.reduce((n,p)=>n+Number(p.amount),0),0);
  await agent.get("/api/accounting/ledger?range=Custom&from=wrong&to=2026-11-23").expect(400);
});

test("export requires Admin, rejects parameters before generating and returns private generic errors", async () => {
  const path = "/api/reports/business-intelligence";
  const before = intelligenceReads;
  const denied = await request(app).get(path).expect(401);
  assert.match(denied.headers["cache-control"], /no-store/);
  await request(app).get("/api/public/reports/business-intelligence").expect(401);
  const agent = request.agent(app);
  await login(agent);
  await agent.get(path + "?scope=all").expect(400);
  await agent.get(path + "?from=2020-01-01&from=today").expect(400);
  await agent.head(path).expect(400);
  assert.equal(intelligenceReads, before);
  const failure = await agent.get(path).expect(500);
  assert.equal(intelligenceReads, before + 1);
  assert.match(failure.headers["cache-control"], /private, no-store/);
  assert.doesNotMatch(failure.text, /SENSITIVE_TEST|stack|prisma/i);
});

test("login rate limiting returns a controlled 429 without account disclosure", async () => {
  let limitedResponse: request.Response | null = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await request(app).post("/api/auth/login").set("Origin", testOrigin)
      .send({ username: "unknown-account", password: "invalid-password" });
    if (response.status === 429) {
      limitedResponse = response;
      break;
    }
  }
  assert.ok(limitedResponse);
  assert.deepEqual(limitedResponse.body, { error: "Too many login attempts. Try again later." });
});
