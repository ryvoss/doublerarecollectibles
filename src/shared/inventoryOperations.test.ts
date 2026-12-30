import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { inventoryTotals, estimates, physicalStock, DEFAULT_INVENTORY_FILTER, DEFAULT_INVENTORY_SORT, selectInventory, stockStatus, needsReorder, validReorderPoint } from "./inventoryOperations";
const item = (productId: number, unitsOnHand: number, unitsInbound = 0, reorderPoint = 10) => ({ productId, productName: `Product ${productId}`, itemId: String(productId), unitsOnHand, unitsInbound, reorderPoint, inventoryValue: unitsOnHand * 2 });
test("fresh inventory defaults to in-stock and descending on hand", () => {
  assert.equal(DEFAULT_INVENTORY_FILTER, "stock"); assert.equal(DEFAULT_INVENTORY_SORT, "onHandDesc");
  assert.deepEqual(selectInventory([item(1, 0), item(2, 6), item(3, 20)]).map(x => x.productId), [3, 2]);
});
test("stock statuses use each product threshold and keep inbound separate", () => {
  assert.equal(stockStatus(item(1, 0)), "Out of Stock");
  assert.equal(stockStatus(item(1, 10)), "Reorder Recommended");
  assert.equal(stockStatus(item(1, 6, 20)), "Restock On The Way");
  assert.equal(stockStatus(item(1, 11)), "Healthy");
  assert.equal(stockStatus(item(1, 6, 0, 5)), "Healthy");
  assert.equal(stockStatus(item(1, 0, 2, 0)), "Restock On The Way");
});
test("quick filters distinguish exhausted stock, inbound coverage and partial restocks", () => {
  const items = [item(1, 0), item(2, 6), item(3, 6, 20), item(4, 6, 2), item(5, 20), item(6, 0, 20)];
  const ids = (filter: "reorder" | "inbound" | "out") => selectInventory(items, filter, "name").map(x => x.productId);
  assert.deepEqual(ids("reorder"), [1, 2, 4]); assert.deepEqual(ids("inbound"), [3, 4, 6]); assert.deepEqual(ids("out"), [1, 6]);
  assert.equal(needsReorder(item(1, 6, 4)), true); assert.equal(needsReorder(item(1, 6, 5)), false);
});
test("sorts are deterministic, prioritize reorder groups and never mutate source", () => {
  const items = [item(5, 20), item(3, 6, 20), item(2, 6), item(1, 0), item(4, 2, 1), item(6, 6)];
  assert.deepEqual(selectInventory(items, "all", "priority").map(x => x.productId), [1, 2, 6, 4, 3, 5]);
  assert.deepEqual(selectInventory(items, "all", "onHandAsc").map(x => x.productId), [1, 4, 2, 3, 6, 5]);
  assert.equal(selectInventory(items, "all", "value")[0].productId, 5);
  assert.deepEqual(items.map(x => x.productId), [5, 3, 2, 1, 4, 6]);
  assert.equal(selectInventory(items, "all", "name", "product 4").length, 1);
});
test("reorder points default in the database and accept only bounded integers", () => {
  const schema = readFileSync(new URL("../../prisma/schema.prisma", import.meta.url), "utf8");
  assert.match(schema, /reorderPoint\s+Int\s+@default\(10\)/);
  for (const value of [0, 10, 200, 1000000]) assert.equal(validReorderPoint(value), true);
  for (const value of [-1, 1.2, 1000001, null, "10", true, NaN]) assert.equal(validReorderPoint(value), false);
});

test("physical warnings use on-hand only, including custom and disabled thresholds", () => {
  assert.deepEqual([0, 1, 3, 4, 10, 11].map(q => physicalStock(item(1, q, 50))),
    ["Out of Stock", "Dangerously Low", "Dangerously Low", "Low", "Low", "Plenty"]);
  assert.equal(physicalStock(item(1, 6, 0, 20)), "Dangerously Low");
  assert.equal(physicalStock(item(1, 1, 0, 0)), "Plenty");
  assert.equal(needsReorder(item(1, 2, 20)), false);
});

test("on-hand estimates use remaining cents, distinguish blank and zero, and sort missing values last", () => {
  const box = { ...item(1, 20, 30), onHandInventoryValue: 550, expectedSalePrice: 40 };
  assert.deepEqual(estimates(box), { quantity: 20, cost: 27.5, totalCost: 550, price: 40, profit: 12.5, margin: 31.25, total: 250 });
  assert.equal(estimates(box, null).total, null);
  assert.equal(estimates(box, 0).total, -550);
  assert.equal(estimates(box, 0).margin, null);
  const split = { ...box, productId: 2, unitsOnHand: 3, onHandInventoryValue: 10 };
  assert.equal(estimates(split).total, 110);
  const missing = { ...box, productId: 3, expectedSalePrice: null };
  for (const descending of [true, false]) {
    assert.deepEqual(selectInventory([missing, box, split], "all", { column: "total", descending }).map(x => x.productId),
      descending ? [1, 2, 3] : [2, 1, 3]);
  }
});

test("total cost sorts by available basis and keeps cents lost in the displayed average", () => {
  const three = { ...item(1, 3, 10), onHandInventoryValue: 10, expectedSalePrice: 3.33 };
  const one = { ...item(2, 1), onHandInventoryValue: 9.99, expectedSalePrice: 0 };
  const inbound = { ...item(3, 0, 4), onHandInventoryValue: 0, expectedSalePrice: 100 };
  assert.equal(estimates(three).totalCost, 10);
  assert.equal(estimates(three).total, -0.01);
  assert.equal(estimates(inbound).totalCost, null);
  for (const descending of [true, false]) {
    const rows = selectInventory([one, inbound, three], "all", { column: "totalCost", descending });
    assert.deepEqual(rows.map(row => row.productId), descending ? [1, 2, 3] : [2, 1, 3]);
  }
});

test("sealed projections include inactive basis and distinguish missing, zero and inbound prices", () => {
  const products = [
    { unitsOnHand: 3, unitsInbound: 2, onHandInventoryValue: 10, inventoryValue: 16.67, expectedSalePrice: 3.33, catalogEligible: false },
    { unitsOnHand: 1, unitsInbound: 0, onHandInventoryValue: 1.01, inventoryValue: 1.01, expectedSalePrice: 0 },
    { unitsOnHand: 2, unitsInbound: 0, onHandInventoryValue: 30, inventoryValue: 30, expectedSalePrice: null },
    { unitsOnHand: 0, unitsInbound: 3, onHandInventoryValue: 0, inventoryValue: 13.27, expectedSalePrice: null },
    { unitsOnHand: 0, unitsInbound: 1, onHandInventoryValue: 0, inventoryValue: 4.05, expectedSalePrice: 10 },
  ];
  assert.deepEqual(inventoryTotals(products, "onHand"), { cost: 41.01, revenue: 9.99, profit: -1.02, missing: 1 });
  assert.deepEqual(inventoryTotals(products, "complete"), { cost: 65, revenue: 26.65, profit: 4.92, missing: 2 });
  assert.deepEqual(inventoryTotals([products[2]], "onHand"), { cost: 30, revenue: null, profit: null, missing: 1 });
  assert.equal(inventoryTotals([products[1]], "complete").profit, -1.01);
});
