import { prisma } from "../prisma";
import { remainingBatchCost, splitRemainingBatchCost } from "./inventoryCost";

const money = (value: number) => (Math.round(value * 100) / 100).toFixed(2);

type BusinessPositionProduct = {
  expectedSalePrice: unknown | null;
  defaultPackPrice: unknown | null;
  inventoryBatches: Array<{
    quantityPurchased: number;
    quantityReceived: number;
    quantitySold: number;
    quantityConverted: number;
    landedCost: unknown;
    landedUnitCost: unknown;
    saleAllocations: Array<{ totalCost: unknown }>;
    packPoolAllocations: Array<{ totalCost: unknown }>;
  }>;
  packPoolsAsSource: Array<{ packsRemaining: number; remainingCostBasis: unknown }>;
};

export function calculateSealedInventoryPosition(products: BusinessPositionProduct[]) {
  let sealedInventoryCost = 0;
  let sealedInventoryOnHandCost = 0;
  let sealedInventoryInboundCost = 0;
  let sealedExpectedRetail = 0;
  let missingExpectedPriceProducts = 0;
  let missingExpectedPriceUnits = 0;
  for (const product of products) {
    let productUnits = 0;
    let packUnits = 0;
    for (const batch of product.inventoryBatches) {
      const ownedRemaining = batch.quantityPurchased - batch.quantitySold - batch.quantityConverted;
      sealedInventoryCost += remainingBatchCost(batch);
      const splitCost = splitRemainingBatchCost(batch);
      sealedInventoryOnHandCost += splitCost.onHandCost;
      sealedInventoryInboundCost += splitCost.inboundCost;
      productUnits += ownedRemaining;
      if (product.expectedSalePrice !== null) sealedExpectedRetail += ownedRemaining * Number(product.expectedSalePrice);
    }
    for (const pool of product.packPoolsAsSource) {
      // The Box batch cost transferred to this pool was already removed from
      // remainingBatchCost, so adding the pool cost includes it exactly once.
      sealedInventoryCost += Number(pool.remainingCostBasis);
      sealedInventoryOnHandCost += Number(pool.remainingCostBasis);
      packUnits += pool.packsRemaining;
      if (product.defaultPackPrice !== null) sealedExpectedRetail += pool.packsRemaining * Number(product.defaultPackPrice);
    }
    const missingBoxUnits = productUnits > 0 && product.expectedSalePrice === null ? productUnits : 0;
    const missingPackUnits = packUnits > 0 && product.defaultPackPrice === null ? packUnits : 0;
    if (missingBoxUnits + missingPackUnits > 0) {
      missingExpectedPriceProducts++;
      missingExpectedPriceUnits += missingBoxUnits + missingPackUnits;
    }
  }
  return {
    sealedInventoryCost,
    sealedInventoryOnHandCost,
    sealedInventoryInboundCost,
    sealedExpectedRetail,
    missingExpectedPriceProducts,
    missingExpectedPriceUnits,
  };
}

export function latestSinglesValuation(visits: {
  status: string; startedAt: Date | null; finalizedAt: Date | null; visitDate: Date;
  startingSinglesValue: unknown; endingSinglesValue: unknown;
}[]) {
  return visits.map(visit => ({
    value: visit.status === "ACTIVE" ? Number(visit.startingSinglesValue) : Number(visit.endingSinglesValue),
    recordedAt: visit.status === "ACTIVE" ? visit.startedAt ?? visit.visitDate : visit.finalizedAt ?? visit.visitDate,
    source: visit.status === "ACTIVE" ? "ACTIVE_SHOW_START" as const : "FINALIZED_SHOW_END" as const,
  })).filter(item => Number.isFinite(item.value)).sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())[0] ?? null;
}

export async function calculateBusinessPosition(database: Pick<typeof prisma, "$transaction"> = prisma) {
  return database.$transaction(async tx => {
  const [fundGroups, products, visits, credits] = await Promise.all([
    tx.fundEntry.groupBy({ by: ["source"], _sum: { amount: true } }),
    tx.product.findMany({
      where: { OR: [
        { active: true, sellable: true },
        { inventoryBatches: { some: {} } },
        { packPoolsAsSource: { some: { OR: [{ packsRemaining: { gt: 0 } }, { remainingCostBasis: { not: 0 } }] } } },
      ] },
      select: {
        expectedSalePrice: true,
        inventoryBatches: { select: { quantityPurchased: true, quantityReceived: true, quantitySold: true, quantityConverted: true, landedCost: true, landedUnitCost: true, saleAllocations: { select: { totalCost: true } }, packPoolAllocations: { select: { totalCost: true } } } },
        packPoolsAsSource: { select: { packsRemaining: true, remainingCostBasis: true } },
        defaultPackPrice: true,
      },
    }),
    tx.showVisit.findMany({
      where: { OR: [{ status: "ACTIVE" }, { status: "FINALIZED", endingSinglesValue: { not: null } }] },
      select: { status: true, startedAt: true, finalizedAt: true, visitDate: true, startingSinglesValue: true, endingSinglesValue: true },
    }),
    tx.supplierCredit.aggregate({ _sum: { remainingAmount: true } }),
  ]);
  const sealedFunds = Number(fundGroups.find(group => group.source === "SEALED")?._sum.amount ?? 0);
  const singlesFunds = Number(fundGroups.find(group => group.source === "SINGLES")?._sum.amount ?? 0);
  const { sealedInventoryCost, sealedInventoryOnHandCost, sealedInventoryInboundCost, sealedExpectedRetail, missingExpectedPriceProducts, missingExpectedPriceUnits } =
    calculateSealedInventoryPosition(products);
  const valuation = latestSinglesValuation(visits);
  const supplierCreditBalance = Number(credits._sum.remainingAmount ?? 0);
  const totalBusinessFunds = sealedFunds + singlesFunds;
  const totalBusinessValue = valuation ? totalBusinessFunds + sealedInventoryCost + supplierCreditBalance + valuation.value : null;
  return {
    supplierCreditBalance,
    sealedFunds: Number(money(sealedFunds)), singlesFunds: Number(money(singlesFunds)), totalBusinessFunds: Number(money(totalBusinessFunds)),
    sealedInventoryCost: Number(money(sealedInventoryCost)),
    sealedInventoryOnHandCost: Number(money(sealedInventoryOnHandCost)),
    sealedInventoryInboundCost: Number(money(sealedInventoryInboundCost)),
    sealedExpectedRetail: Number(money(sealedExpectedRetail)),
    expectedPricingComplete: missingExpectedPriceProducts === 0,
    missingExpectedPriceProducts,
    missingExpectedPriceUnits,
    singlesInventoryValue: valuation ? Number(money(valuation.value)) : null,
    singlesValuationRecordedAt: valuation?.recordedAt ?? null, singlesValuationSource: valuation?.source ?? null,
    totalBusinessValue: totalBusinessValue === null ? null : Number(money(totalBusinessValue)),
  };
  }, { isolationLevel: "RepeatableRead" });
}

export async function captureBusinessPositionSnapshot(
  now = new Date(),
  database: Pick<typeof prisma, "$transaction" | "businessPositionSnapshot"> = prisma,
) {
  const position = await calculateBusinessPosition(database);
  const snapshotDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const data = {
    snapshotAt: now,
    supplierCreditBalance: money(position.supplierCreditBalance),
    totalBusinessFunds: money(position.totalBusinessFunds), sealedFunds: money(position.sealedFunds), singlesFunds: money(position.singlesFunds),
    sealedInventoryCost: money(position.sealedInventoryCost),
    sealedInventoryOnHandCost: money(position.sealedInventoryOnHandCost),
    sealedInventoryInboundCost: money(position.sealedInventoryInboundCost),
    singlesInventoryValue: position.singlesInventoryValue === null ? null : money(position.singlesInventoryValue),
    totalBusinessValue: position.totalBusinessValue === null ? null : money(position.totalBusinessValue), sealedExpectedRetail: money(position.sealedExpectedRetail),
    expectedPricingComplete: position.expectedPricingComplete,
    missingExpectedPriceProducts: position.missingExpectedPriceProducts,
    missingExpectedPriceUnits: position.missingExpectedPriceUnits,
  };
  return database.businessPositionSnapshot.upsert({ where: { snapshotDate }, create: { snapshotDate, ...data }, update: data });
}

export function projectBusinessPositionHistory(
  snapshots: Awaited<ReturnType<typeof prisma.businessPositionSnapshot.findMany>>,
  interval: "weekly" | "monthly",
) {
  const grouped = new Map<string, typeof snapshots[number]>();
  for (const snapshot of snapshots) {
    const date = new Date(snapshot.snapshotDate);
    let period: string;
    if (interval === "monthly") period = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    else {
      const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      period = monday.toISOString().slice(0, 10);
    }
    grouped.set(period, snapshot);
  }
  return [...grouped.entries()].map(([period, snapshot]) => ({
    period, snapshotDate: snapshot.snapshotDate, snapshotAt: snapshot.snapshotAt,
    totalBusinessFunds: Number(snapshot.totalBusinessFunds), sealedFunds: Number(snapshot.sealedFunds), singlesFunds: Number(snapshot.singlesFunds),
    supplierCreditBalance: Number(snapshot.supplierCreditBalance),
    sealedInventoryCost: Number(snapshot.sealedInventoryCost),
    sealedInventoryOnHandCost: Number(snapshot.sealedInventoryOnHandCost),
    sealedInventoryInboundCost: Number(snapshot.sealedInventoryInboundCost),
    singlesInventoryValue: snapshot.singlesInventoryValue === null ? null : Number(snapshot.singlesInventoryValue),
    totalBusinessValue: snapshot.totalBusinessValue === null ? null : Number(snapshot.totalBusinessValue), sealedExpectedRetail: Number(snapshot.sealedExpectedRetail),
    expectedPricingComplete: snapshot.expectedPricingComplete,
    missingExpectedPriceProducts: snapshot.missingExpectedPriceProducts,
    missingExpectedPriceUnits: snapshot.missingExpectedPriceUnits,
  }));
}
