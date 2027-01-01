import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import router from "./inventory";
import { estimates, inventoryTotals } from "../../shared/inventoryOperations";
import { prisma } from "../prisma";

const app = express(); app.use(express.json()); app.use(router);
test("inventory summary retains receiving and cost splits while exposing admin reorder settings", async t => {
  const product = { id: 1, itemId: "BOX", name: "Box", active: true, sellable: true, type: "SEALED", reorderPoint: 4, expectedSalePrice: 20, unitType: "BOX", packsPerBox: null, packDisplayName: null, defaultPackPrice: null, packPoolsAsSource: [], inventoryBatches: [
    { quantityPurchased: 10, quantityReceived: 6, quantitySold: 1, quantityConverted: 1, landedCost: 100, landedUnitCost: 10, saleAllocations: [{ totalCost: 10 }], packPoolAllocations: [{ totalCost: 10 }] },
    { quantityPurchased: 2, quantityReceived: 2, quantitySold: 0, quantityConverted: 0, landedCost: 40, landedUnitCost: 20, saleAllocations: [], packPoolAllocations: [] },
  ] };
  const delegate = prisma.product as unknown as { findMany: (args: { where: { active?: boolean; sellable?: boolean; OR?: object[] } }) => Promise<unknown> };
  const original = delegate.findMany; t.after(() => { delegate.findMany = original; });
  delegate.findMany = async ({ where }) => {
    const empty = { ...product, id: 2, active: true, inventoryBatches: [], reorderPoint: 10 };
    if (where.OR) {
      assert.deepEqual(where.OR, [{ active: true, sellable: true }, { inventoryBatches: { some: {} } }]);
      return [product, empty];
    }
    assert.deepEqual(where, { active: true, sellable: true });
    return product.active ? [product, empty] : [empty];
  };
  const response = await request(app).get("/").expect(200);
  const [stock, empty] = response.body;
  assert.equal(stock.unitsOnHand, 6); assert.equal(stock.unitsInbound, 4);
  assert.equal(stock.onHandInventoryValue, 80); assert.equal(stock.inboundInventoryValue, 40); assert.equal(stock.inventoryValue, 120);
  assert.equal(stock.unitCost, 13.33); assert.equal(stock.reorderPoint, 4);
  assert.equal(empty.unitsOnHand, 0); assert.equal(empty.unitCost, null); assert.equal(empty.reorderPoint, 10);
  product.active = false;
  const owned = await request(app).get("/?scope=owned").expect(200);
  assert.deepEqual(owned.body[0], { ...stock, catalogEligible: false });
  const remaining = estimates(owned.body[0]);
  assert.equal(remaining.totalCost, 80);
  assert.equal(remaining.total, 40);
  assert.equal(inventoryTotals(owned.body, "onHand").cost, 80);
  const complete = inventoryTotals(owned.body, "complete");
  assert.deepEqual(complete, { cost: 120, revenue: 200, profit: 80, missing: 0 });
  product.inventoryBatches[0].quantityReceived = 10;
  const received = await request(app).get("/?scope=owned").expect(200);
  assert.deepEqual(inventoryTotals(received.body, "onHand"), complete);
  assert.deepEqual(inventoryTotals(received.body, "complete"), complete);
  const selling = await request(app).get("/").expect(200);
  assert.deepEqual(selling.body.map((item: { productId: number }) => item.productId), [2]);
});
test("reorder update changes only the eligible product threshold", async t => {
  let query: unknown;
  const delegate = prisma.product as unknown as { updateMany: (args: unknown) => Promise<unknown> };
  const original = delegate.updateMany; t.after(() => { delegate.updateMany = original; });
  delegate.updateMany = async (args: unknown) => { query = args; return { count: 1 }; };
  await request(app).patch("/7/reorder-point").send({ reorderPoint: 25 }).expect(200);
  assert.deepEqual(query, { where: { id: 7, active: true, sellable: true, type: "SEALED" }, data: { reorderPoint: 25 } });
});

test("price edits follow the default without writing overrides and reject conflicting or malformed writes", async t => {
  const delegate = prisma.product as unknown as {
    findUnique: () => Promise<unknown>;
    updateMany: (args: {data: object; where: {expectedSalePrice: number | null}}) => Promise<{count: number}>;
  };
  const original = { findUnique: delegate.findUnique, updateMany: delegate.updateMany };
  t.after(() => { Object.assign(delegate, original); });
  const product = { type: "SEALED", publicPrice: null as number | null, useExpectedPriceFallback: true, expectedSalePrice: 85 as number | null };
  delegate.findUnique = async () => product;
  const writes: object[] = [];
  delegate.updateMany = async ({ where, data }) => {
    if (where.expectedSalePrice !== product.expectedSalePrice) return { count: 0 };
    writes.push(data);
    Object.assign(product, data);
    return { count: 1 };
  };
  const patch = (previousPrice: number | null, expectedSalePrice: unknown) =>
    request(app).patch("/7/expected-sale-price").send({ previousPrice, expectedSalePrice });
  for (const value of [-1, 1.111, "4", 100000000]) await patch(85, value).expect(400);
  await patch(85, 75).expect(200);
  assert.deepEqual(writes, [{ expectedSalePrice: 75 }]);
  await patch(85, 70).expect(409);
  await patch(75, null).expect(200);
  await patch(null, 0).expect(200);
  assert.equal(product.publicPrice, null);
  assert.equal(product.useExpectedPriceFallback, true);
  assert.equal(product.expectedSalePrice, 0);
  assert.equal(writes.length, 3);
});
