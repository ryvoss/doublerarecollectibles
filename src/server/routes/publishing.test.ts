import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import { prisma } from "../prisma";
import products from "./products";
import { productImageStorage } from "../services/productImageStorage";
import { effectivePublicPrice, listingEligibility, listingIssues } from "../../shared/publicInventory";

const item = {
  id: 7, name: "Internal", displayName: "Public box", publicType: "Booster box", publicLanguage: "Japanese",
  active: true, sellable: true, publicVisible: true, featured: true, publicSlug: "public-box",
  publicPrice: null, expectedSalePrice: 85, useExpectedPriceFallback: true, compareAtPrice: null,
  priceUpdatedAt: null, showWhenSoldOut: false, stockStatus: "IN_STOCK" as const,
  imageKey: "products/7/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.png", publicImageApproved: false,
};

test("public pricing follows expected, respects zero and keeps legacy blanks explicit", () => {
  assert.equal(effectivePublicPrice(item), 85);
  assert.equal(effectivePublicPrice({ ...item, expectedSalePrice: 91 }), 91);
  assert.equal(effectivePublicPrice({ ...item, publicPrice: 0 }), 0);
  assert.equal(effectivePublicPrice({ ...item, useExpectedPriceFallback: false }), null);
  assert.equal(effectivePublicPrice({ ...item, expectedSalePrice: null }), null);
  for (const value of [-1, Infinity, NaN, 1.111]) assert.equal(effectivePublicPrice({ ...item, publicPrice: value }), null);
});

test("only ready, published stock can be featured, including products using placeholders", () => {
  assert.deepEqual(listingEligibility(item), { eligible: true, featured: true });
  for (const changes of [{ active: false }, { sellable: false }, { publicVisible: false }, { publicSlug: null },
    { publicType: " " }, { publicLanguage: null }, { displayName: "" }, { expectedSalePrice: null }]) {
    assert.deepEqual(listingEligibility({ ...item, ...changes }), { eligible: false, featured: false });
  }
  assert.ok(listingIssues({ ...item, publicVisible: false }).length);
  const sold = { ...item, stockStatus: "SOLD_OUT" as const };
  assert.equal(listingEligibility(sold).eligible, false);
  assert.deepEqual(listingEligibility({ ...sold, showWhenSoldOut: true }), { eligible: true, featured: false });
  assert.equal(listingEligibility({ ...sold, showWhenSoldOut: true, stockStatus: "COMING_SOON" }).eligible, false);
});

test("admin listing writes validate the final state and bind approval to the assigned revision", async t => {
  const app = express();
  app.use(express.json(), products);
  const record = { ...item, publicPrice: 95 as number | null, useExpectedPriceFallback: false, publicSlug: null as string | null };
  const writes: Record<string, unknown>[] = [];
  const client = prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<void>) => Promise<void> };
  const original = client.$transaction;
  t.after(() => { client.$transaction = original; });
  client.$transaction = async fn => fn({ product: {
    findMany: async () => [record],
    update: async ({ data }: { data: Record<string, unknown> }) => {
      writes.push(data);
      Object.assign(record, data);
      return record;
    },
  } });
  const patch = (change: object) => request(app).patch("/public-listings").send({ updates: [{ id: 7, ...change }] });
  for (const bad of [{ publicLanguage: " " }, { publicVisible: false }, { expectedSalePrice: 99 },
    { publicSlug: "unsafe" }, { approvedImageUrl: "/stale" }, { publicImageApproved: true }, { showWhenSoldOut: 1 }]) {
    await patch(bad).expect(400);
  }
  assert.equal(writes.length, 0);
  await patch({ publicPrice: null }).expect(200);
  assert.equal(writes[0]?.publicPrice, null);
  assert.equal(record.useExpectedPriceFallback, true);
  assert.equal(record.publicPrice, null);
  assert.equal(record.expectedSalePrice, 85);
  assert.match(record.publicSlug ?? "", /^public-box-[a-f0-9-]+$/);
  const slug = record.publicSlug;
  await patch({ displayName: "Updated", approvedImageUrl: "/api/public/product-images/7/" + record.imageKey.split("/").pop() }).expect(200);
  assert.equal(record.publicImageApproved, true);
  assert.equal(record.publicSlug, slug);
  record.imageKey = "products/7/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb.png";
  await patch({ approvedImageUrl: "/api/public/product-images/7/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa.png" }).expect(400);
  record.expectedSalePrice = 0;
  await patch({ approvedImageUrl: null }).expect(200);
  assert.equal(record.publicImageApproved, false);
  Object.assign(record, { expectedSalePrice: null });
  await patch({ publicVisible: true }).expect(400);
  await patch({ publicVisible: false, featured: false }).expect(200);
  Object.assign(record, { useExpectedPriceFallback: false, expectedSalePrice: 34 });
  await patch({ publicVisible: true }).expect(400);
  await patch({ useExpectedPriceFallback: true, publicVisible: true }).expect(200);
  assert.equal(record.publicSlug, slug);
  assert.equal(record.expectedSalePrice, 34);
  assert.equal(record.publicPrice, null);
  assert.ok(writes.every(data => !("expectedSalePrice" in data) && !("imageKey" in data)));
});

test("listing stock uses actual receipts less sales and pack conversions, and keeps inbound separate", async t => {
  const app = express();
  app.use(products);
  const delegate = prisma.product as unknown as { findMany: (args: { where: object }) => Promise<unknown> };
  const original = delegate.findMany;
  t.after(() => { delegate.findMany = original; });
  delegate.findMany = async ({ where }) => {
    assert.deepEqual(where, { active: true, sellable: true, unitType: { not: "CASE" } });
    return [0, 2, 3, 6].map(received => ({
      ...item, imageKey: null, priceUpdatedAt: null, inventoryBatches: received === 0 ? [] : [{
        quantityPurchased: 6, quantityReceived: received, quantitySold: 1, quantityConverted: 1,
      }],
    }));
  };
  const result = await request(app).get("/public-listings").expect(200);
  assert.deepEqual(result.body.map((row: { stockStatus: string }) => row.stockStatus),
    ["SOLD_OUT", "COMING_SOON", "LOW_STOCK", "IN_STOCK"]);
  assert.ok(result.body.every((row: object) => !("inventoryBatches" in row) && !("imageKey" in row)));
});

test("image replacement and removal each revoke approval in the same conditional write", async t => {
  const app = express();
  app.use(products);
  const delegate = prisma.product as unknown as {
    findUnique: () => Promise<unknown>;
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
  const original = { findUnique: delegate.findUnique, updateMany: delegate.updateMany };
  const save = productImageStorage.saveProductImage;
  const remove = productImageStorage.deleteProductImage;
  t.after(() => {
    Object.assign(delegate, original);
    productImageStorage.deleteProductImage = remove;
    productImageStorage.saveProductImage = save;
  });
  delegate.findUnique = async () => ({ id: item.id, imageKey: item.imageKey });
  const writes: unknown[] = [];
  delegate.updateMany = async args => { writes.push(args); return { count: 1 }; };
  productImageStorage.deleteProductImage = async key => { assert.equal(key, item.imageKey); };
  const replacement = "products/7/cccccccc-cccc-4ccc-accc-cccccccccccc.png";
  productImageStorage.saveProductImage = async () => replacement;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  await request(app).put("/7/image").set("Content-Type", "image/png").set("x-file-name", "product.png").send(png).expect(200);
  assert.deepEqual(writes.pop(), { where: { id: 7, imageKey: item.imageKey }, data: { imageKey: replacement, publicImageApproved: false } });
  await request(app).delete("/7/image").expect(200);
  assert.deepEqual(writes, [{ where: { id: 7, imageKey: item.imageKey }, data: { imageKey: null, publicImageApproved: false } }]);
});
