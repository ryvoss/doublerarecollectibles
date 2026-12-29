import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateBusinessPosition, calculateSealedInventoryPosition, captureBusinessPositionSnapshot, projectBusinessPositionHistory } from "./businessPosition";

test("Business Health includes transferred PackPool cost once and excludes converted Box retail", () => {
  const result = calculateSealedInventoryPosition([{
    expectedSalePrice: 100,
    defaultPackPrice: 6,
    inventoryBatches: [{
      quantityPurchased: 1,
      quantityReceived: 1,
      quantitySold: 0,
      quantityConverted: 1,
      landedCost: 75.28,
      landedUnitCost: 75.28,
      saleAllocations: [],
      packPoolAllocations: [{ totalCost: 75.28 }],
    }],
    packPoolsAsSource: [{ packsRemaining: 18, remainingCostBasis: 75.28 }],
  }]);

  assert.equal(result.sealedInventoryCost, 75.28);
  assert.equal(result.sealedInventoryOnHandCost, 75.28);
  assert.equal(result.sealedInventoryInboundCost, 0);
  assert.equal(result.sealedExpectedRetail, 108);
  assert.equal(result.missingExpectedPriceProducts, 0);
});

test("Business Health separates inbound cost while retaining owned expected retail", () => {
  const result = calculateSealedInventoryPosition([{
    expectedSalePrice: 100,
    defaultPackPrice: null,
    inventoryBatches: [{
      quantityPurchased: 3,
      quantityReceived: 1,
      quantitySold: 0,
      quantityConverted: 0,
      landedCost: 150,
      landedUnitCost: 50,
      saleAllocations: [],
      packPoolAllocations: [],
    }],
    packPoolsAsSource: [],
  }]);
  assert.equal(result.sealedInventoryCost, 150);
  assert.equal(result.sealedInventoryOnHandCost, 50);
  assert.equal(result.sealedInventoryInboundCost, 100);
  assert.equal(result.sealedExpectedRetail, 300);
});

test("Business Health preserves current valuation and upserts the same local calendar day", async () => {
  let credit = 25;
  let sealedFunds = 100;
  let landedCost = 90;
  const batch = {
    quantityPurchased: 3, quantityReceived: 2, quantitySold: 0, quantityConverted: 0,
    get landedCost() { return landedCost; },
    get landedUnitCost() { return landedCost / 3; },
    saleAllocations: [], packPoolAllocations: [],
  };
  const tx = {
    fundEntry: { groupBy: async () => [{source: "SEALED", _sum: {amount: sealedFunds}}, {source: "SINGLES", _sum: {amount: 20}}] },
    product: { findMany: async () => [{expectedSalePrice: 55, defaultPackPrice: null, inventoryBatches: [batch], packPoolsAsSource: []}] },
    showVisit: { findMany: async () => [
      {status: "FINALIZED", finalizedAt: new Date("2026-11-27T15:00Z"), endingSinglesValue: 40},
      {status: "ACTIVE", startedAt: null, visitDate: new Date("2026-11-28T15:00Z"), startingSinglesValue: 50},
    ] },
    supplierCredit: { aggregate: async () => ({_sum: {remainingAmount: credit}}) },
  };
  const upserts: Array<{ where: {snapshotDate: Date}; create: {snapshotDate: Date}; update: Record<string, unknown> }> = [];
  const database = {
    $transaction: async (run: (fixture: typeof tx) => Promise<unknown>, options: unknown) => {
      assert.deepEqual(options, {isolationLevel: "RepeatableRead"});
      return run(tx);
    },
    businessPositionSnapshot: { upsert: async (input: (typeof upserts)[number]) => {
      upserts.push(input);
      return input.create;
    } },
  } as unknown as NonNullable<Parameters<typeof captureBusinessPositionSnapshot>[1]>;
  const position = await calculateBusinessPosition(database);
  assert.deepEqual([
    position.sealedFunds, position.singlesFunds, position.supplierCreditBalance,
    position.sealedInventoryOnHandCost, position.sealedInventoryInboundCost,
    position.sealedInventoryCost, position.singlesInventoryValue, position.totalBusinessValue,
  ], [100, 20, 25, 60, 30, 90, 50, 285]);
  assert.equal(position.singlesValuationSource, "ACTIVE_SHOW_START");
  await captureBusinessPositionSnapshot(new Date(2026, 10, 28, 0, 1), database);
  // Model already committed amendment and correction effects. Purchasing tests cover posting.
  credit = 40;
  sealedFunds = 94;
  landedCost = 75;
  await captureBusinessPositionSnapshot(new Date(2026, 10, 28, 23, 59), database);
  await captureBusinessPositionSnapshot(new Date(2026, 10, 29, 0, 1), database);
  assert.deepEqual(upserts.map(input => input.where.snapshotDate), [
    new Date(2026, 10, 28), new Date(2026, 10, 28), new Date(2026, 10, 29),
  ]);
  for (const input of upserts) assert.deepEqual(input.create, {snapshotDate: input.where.snapshotDate, ...input.update});
  assert.equal(upserts[0].update.totalBusinessValue, "285.00");
  assert.equal(upserts[1].update.totalBusinessValue, "279.00");
  assert.equal(upserts[1].update.sealedInventoryInboundCost, "25.00");
});

test("Business Health retains sealed and transferred pack basis when a catalog product is deactivated", async () => {
  const product = {
    active: true, expectedSalePrice: 40, defaultPackPrice: 6,
    inventoryBatches: [{ quantityPurchased: 3, quantityReceived: 2, quantitySold: 0,
      quantityConverted: 1, landedCost: 90, landedUnitCost: 30,
      saleAllocations: [], packPoolAllocations: [{ totalCost: 30 }] }],
    packPoolsAsSource: [{ packsRemaining: 4, remainingCostBasis: 20 }],
  };
  const tx = {
    fundEntry: { groupBy: async () => [] },
    product: { findMany: async ({ where }: { where: object }) => {
      assert.deepEqual(where, { OR: [
        { active: true, sellable: true },
        { inventoryBatches: { some: {} } },
        { packPoolsAsSource: { some: { OR: [{ packsRemaining: { gt: 0 } }, { remainingCostBasis: { not: 0 } }] } } },
      ] });
      return [product];
    } },
    showVisit: { findMany: async () => [] },
    supplierCredit: { aggregate: async () => ({ _sum: { remainingAmount: null } }) },
  };
  const database = {
    $transaction: async (run: (fixture: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as NonNullable<Parameters<typeof calculateBusinessPosition>[0]>;
  const before = await calculateBusinessPosition(database);
  product.active = false;
  const after = await calculateBusinessPosition(database);
  assert.deepEqual(after, before);
  assert.deepEqual([after.sealedInventoryCost, after.sealedInventoryOnHandCost, after.sealedInventoryInboundCost], [80, 50, 30]);
});

test("Position history retains the latest snapshot per UTC week or month", () => {
  const snapshots = [
    ["2026-11-29", "10.00"], // Sunday
    ["2026-11-30", "20.00"], // Monday
    ["2026-12-01", "30.00"], // Same week, new month
    ["2026-12-07", null],    // Next week, incomplete valuation
  ].map(([day, totalBusinessValue]) => ({
    snapshotDate: new Date(`${day}T00:00:00Z`),
    snapshotAt: new Date(`${day}T15:00:00Z`),
    totalBusinessValue,
    singlesInventoryValue: null,
    totalBusinessFunds: "10.00",
    sealedFunds: "10.00",
    singlesFunds: "0.00",
    supplierCreditBalance: "0.00",
    sealedInventoryCost: "0.00",
    sealedInventoryOnHandCost: "0.00",
    sealedInventoryInboundCost: "0.00",
    sealedExpectedRetail: "0.00",
    expectedPricingComplete: true,
    missingExpectedPriceProducts: 0,
    missingExpectedPriceUnits: 0,
  })) as unknown as Parameters<typeof projectBusinessPositionHistory>[0];
  const periods = (interval: "weekly" | "monthly") => projectBusinessPositionHistory(snapshots, interval)
    .map(row => [row.period, row.snapshotDate.toISOString().slice(0, 10), row.totalBusinessValue]);
  assert.deepEqual(periods("weekly"), [
    ["2026-11-23", "2026-11-29", 10],
    ["2026-11-30", "2026-12-01", 30],
    ["2026-12-07", "2026-12-07", null],
  ]);
  assert.deepEqual(periods("monthly"), [
    ["2026-11", "2026-11-30", 20],
    ["2026-12", "2026-12-07", null],
  ]);
});
