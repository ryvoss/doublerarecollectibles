import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../generated/prisma/client";
import { aggregatePackInventory, listPackInventory } from "./packInventory";
import type { PackInventoryPool } from "./packInventory";

const source = {
  id: 3,
  itemId: "GEM6-BOX",
  name: "Gem 6 Box",
  active: true,
  sellable: true,
  unitType: "BOX" as const,
  packDisplayName: "Gem 6 Pack",
  defaultPackPrice: new Prisma.Decimal("6.00"),
};

test("pack inventory groups derived packs by source Box", () => {
  const pools: PackInventoryPool[] = [
    { sourceBoxProductId: 3, packDisplayName: "Gem 6 Pack", packsRemaining: 12, remainingCostBasis: new Prisma.Decimal("50.19"), sourceBoxProduct: source },
    { sourceBoxProductId: 3, packDisplayName: "Gem 6 Pack", packsRemaining: 6, remainingCostBasis: new Prisma.Decimal("25.09"), sourceBoxProduct: source },
  ];
  assert.deepEqual(aggregatePackInventory(pools), [{
    sourceBoxProductId: 3,
    itemId: "GEM6-BOX",
    sourceBoxProductName: "Gem 6 Box",
    packDisplayName: "Gem 6 Pack",
    packsOnHand: 18,
    remainingCostBasis: 75.28,
    costPerPack: 4.182222,
    defaultPackPrice: 6,
    expectedRetailValue: 108,
    potentialGrossProfit: 32.72,
    potentialGrossMargin: 3272 / 10800,
    poolCount: 2,
  }]);
});

test("pack inventory keeps missing derived-pack pricing explicit", () => {
  const result = aggregatePackInventory([{
    sourceBoxProductId: 3,
    packDisplayName: "Gem 6 Pack",
    packsRemaining: 18,
    remainingCostBasis: new Prisma.Decimal("75.28"),
    sourceBoxProduct: { ...source, defaultPackPrice: null },
  }]);
  assert.equal(result[0].defaultPackPrice, null);
  assert.equal(result[0].expectedRetailValue, null);
  assert.equal(result[0].potentialGrossProfit, null);
});

test("owned pack reporting retains basis after the source Box is deactivated", async () => {
  const box = { ...source };
  const pool: PackInventoryPool = {
    sourceBoxProductId: box.id, packDisplayName: "Gem 6 Pack", packsRemaining: 18,
    remainingCostBasis: new Prisma.Decimal("75.28"), sourceBoxProduct: box,
  };
  const database = {
    packPool: { findMany: async ({ where }: { where: object }) => {
      if ("OR" in where) {
        assert.deepEqual(where, { OR: [{ packsRemaining: { gt: 0 } }, { remainingCostBasis: { not: 0 } }] });
        return [pool];
      }
      assert.deepEqual(where, { packsRemaining: { gt: 0 }, sourceBoxProduct: { active: true, sellable: true, unitType: "BOX" } });
      return box.active ? [pool] : [];
    } },
  } as unknown as Parameters<typeof listPackInventory>[0];
  const before = await listPackInventory(database, true);
  box.active = false;
  assert.equal(before[0].remainingCostBasis, 75.28);
  assert.deepEqual(await listPackInventory(database, true), before);
  assert.deepEqual(await listPackInventory(database), []);
});
