import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import sharp from "sharp";
import { Prisma } from "../../generated/prisma/client";
import { createPublicCatalogRouter, catalogProduct } from "./publicCatalog";
import type { CatalogSource } from "./publicCatalog";
import { blockRetiredStorefront } from "./mountApiRoutes";
import { noStore } from "../security/httpSecurity";

const item: CatalogSource = {
  id: 8, active: true, sellable: true, unitType: "BOX", publicVisible: true, featured: true,
  displayName: "Public edition", shortDescription: "A customer description", publicSlug: "sample-box",
  publicType: " Booster BOX ", publicLanguage: " japanese ", showWhenSoldOut: false,
  expectedSalePrice: new Prisma.Decimal("21.30"), publicPrice: null, useExpectedPriceFallback: true,
  imageKey: "products/8/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.jpg", publicImageApproved: true,
  inventoryBatches: [{ quantityPurchased: 100, quantityReceived: 8, quantitySold: 2, quantityConverted: 2 }],
};

function fixture() {
  const app = express();
  blockRetiredStorefront(app, noStore);
  const calls = { database: 0, storage: 0, catalog: 0, image: 0 };
  const state = { row: { ...item }, bytes: Buffer.from("bad data"), fail: false };
  app.use("/api/public", createPublicCatalogRouter(async slug => {
    calls.database++;
    if (state.fail) throw Error("private storage secret");
    return slug && slug !== state.row.publicSlug ? [] : [state.row];
  }, {
    async readProductImage(key) {
      calls.storage++;
      assert.equal(key, state.row.imageKey);
      return { data: state.bytes, mimeType: "image/jpeg", extension: "jpg" };
    },
  }, {
    catalog: (_req, _res, next) => { calls.catalog++; next(); },
    image: (_req, _res, next) => { calls.image++; next(); },
  }));
  app.use((_req, res) => res.status(401).end());
  return { app, calls, state };
}

const catalog = "/api/public/catalog";
const detail = catalog + "/sample-box";
const image = catalogProduct(item)!.imageUrl!;

test("catalog and detail project only customer fields, with revision URLs and no private keys", async () => {
  const { app, calls, state } = fixture();
  Object.assign(state.row, { name: "Private", supplier: "Confidential", unitCost: 14, notes: "Internal", margin: 30 });
  const expected = {
    slug: "sample-box", name: "Public edition", description: "A customer description", type: "Booster box",
    language: "Japanese", availability: "In stock", priceCents: 2130, featured: true, imageUrl: image,
  };
  assert.match(image, /^\/api\/public\/catalog-images\/sample-box\/[a-f0-9]{64}\.webp$/);
  await request(app).get(catalog + "?include=supplier").expect(200, { products: [expected] }).expect("Cache-Control", /no-store/);
  await request(app).get(detail).expect(200, expected);
  await request(app).head(detail).expect(200);
  assert.equal(calls.catalog, 3);
  assert.equal(calls.storage, 0);
  state.row.publicPrice = new Prisma.Decimal("0");
  state.row.shortDescription = null;
  state.row.publicImageApproved = false;
  const result = await request(app).get(detail).expect(200);
  assert.equal(result.body.priceCents, 0);
  assert.equal(result.body.imageUrl, null);
  assert.equal("description" in result.body, false);
});

test("hidden, incomplete, unpriced, inbound and sold-out records cannot be retrieved by guessing URLs", async () => {
  const { app, calls, state } = fixture();
  const incoming = { ...item.inventoryBatches[0]!, quantityReceived: 4 };
  for (const patch of [{ active: false }, { sellable: false }, { publicVisible: false }, { unitType: "CASE" as const },
    { publicSlug: null }, { displayName: " " }, { publicType: null }, { publicLanguage: null },
    { expectedSalePrice: null }, { useExpectedPriceFallback: false }, { inventoryBatches: [] },
    { inventoryBatches: [incoming], showWhenSoldOut: true }]) {
    state.row = { ...item, ...patch };
    await request(app).get(catalog).expect(200, { products: [] });
    await request(app).get(detail).expect(404, "");
    await request(app).get(image).expect(404, "");
  }
  assert.equal(calls.storage, 0);
  state.row = { ...item, inventoryBatches: [], showWhenSoldOut: true };
  const sold = await request(app).get(detail).expect(200);
  assert.equal(sold.body.availability, "Sold out");
  assert.equal(sold.body.featured, false);
  state.row.inventoryBatches = [{ ...incoming, quantityReceived: 5 }];
  assert.equal((await request(app).get(detail)).body.availability, "Low stock");
});

test("approved derivatives remove metadata and every revision is rechecked before storage", async () => {
  const { app, state, calls } = fixture();
  state.bytes = await sharp({ create: { width: 1200, height: 600, channels: 3, background: "black" } })
    .withExif({ IFD0: { Artist: "Private owner" } }).jpeg().toBuffer();
  const result = await request(app).get(image).expect(200).expect("Content-Type", "image/webp")
    .expect("Cache-Control", /no-store/).expect("X-Content-Type-Options", "nosniff");
  const meta = await sharp(result.body).metadata();
  assert.equal(meta.width, 960);
  assert.equal(meta.height, 480);
  assert.equal(meta.exif, undefined);
  await request(app).head(image).expect(200);
  assert.equal(calls.image, 2);
  state.row.publicImageApproved = false;
  await request(app).get(image).expect(404);
  state.row.publicImageApproved = true;
  state.row.imageKey = item.imageKey!.replace("products/8/", "products/9/");
  assert.equal(catalogProduct(state.row)?.imageUrl, null);
  await request(app).get(image).expect(404);
  state.row.imageKey = "products/8/../secret.png";
  await request(app).get(image).expect(404);
  state.row.imageKey = item.imageKey!.replace("aaaaaaaa", "bbbbbbbb");
  await request(app).get(image).expect(404);
  await request(app).get(image.replace("sample-box", "unknown")).expect(404);
  assert.equal(calls.storage, 2);
  state.bytes = Buffer.from("<svg>secret</svg>");
  await request(app).get(catalogProduct(state.row)!.imageUrl!).expect(404, "");
});

test("invalid requests fail closed, retired and admin media remain isolated, failures are generic", async () => {
  const { app, calls, state } = fixture();
  await request(app).post(catalog).expect(405).expect("Allow", "GET, HEAD");
  await request(app).delete(image).expect(405);
  await request(app).get(catalog + "/%ZZ").expect(404);
  await request(app).get(catalog + "/invalid/extra").expect(404);
  await request(app).get("/api/public/catalog-images/sample-box/bad.webp").expect(404);
  await request(app).get("/api/public/inventory").expect(404);
  await request(app).get("/api/public/product-images/8/image.jpg").expect(401);
  await request(app).get("/api/public/site").expect(404);
  assert.equal(calls.database, 0);
  state.fail = true;
  await request(app).get(catalog).expect(503, { error: "Catalog unavailable" });
  await request(app).get(detail).expect(503, { error: "Catalog unavailable" });
  await request(app).get(image).expect(404, "");
  assert.equal(calls.storage, 0);
});
