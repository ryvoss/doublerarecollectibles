import type { Prisma } from "../../generated/prisma/client";
import { readAccountingFacts } from "./accounting";
import { loadReinvestment } from "./loadReinvestment";

const productSelect = {
  id: true, name: true, itemId: true, type: true, unitType: true, active: true, sellable: true,
  parentProductId: true, quantityPerParent: true, reorderPoint: true, expectedSalePrice: true, defaultPackPrice: true,
  inventoryBatches: {
    select: {
      id: true, orderLineId: true, quantityPurchased: true, quantityReceived: true, quantitySold: true,
      quantityConverted: true, landedCost: true, landedUnitCost: true,
      saleAllocations: { select: { totalCost: true } }, packPoolAllocations: { select: { totalCost: true } },
      receiptEvents: { select: { id: true, occurredAt: true, quantityDelta: true, type: true }, orderBy: { occurredAt: "asc" } },
    },
  },
  packPoolsAsSource: { select: { id: true, packsRemaining: true, remainingCostBasis: true } },
} satisfies Prisma.ProductSelect;

const orderSelect = {
  id: true, orderNumber: true, orderDate: true, finalizedAt: true, status: true, inTransitAt: true,
  shippingCost: true, tariffCost: true, otherCost: true, adjustment: true,
  lines: { select: {
    id: true, purchasedProductId: true, sellableProductId: true, quantityPurchased: true,
    sellableQuantity: true, productCost: true, landedCost: true, landedUnitCost: true,
  }, orderBy: { id: "asc" } },
  creditApplications: { select: { supplierCreditId: true, amountApplied: true, createdAt: true } },
  amendments: { select: { id: true, settlementType: true, settlementAmount: true, createdAt: true } },
} satisfies Prisma.OrderSelect;

const visitSelect = {
  id: true, showId: true, visitDate: true, status: true, startedAt: true, finalizedAt: true,
  startingSinglesValue: true, endingSinglesValue: true, startingCash: true, endingCash: true,
  startingDigital: true, endingDigital: true, show: { select: { name: true } },
} satisfies Prisma.ShowVisitSelect;

// Exceeding an input bound fails the entire request. Partial lifetime totals are unsafe.
export const rowLimit = 50_000;
export const detailLimit = 2_000;
export class ExportLimit extends Error {}

export async function readBusinessData(tx: Prisma.TransactionClient, asOf: string, detailFrom: string) {
  const take = rowLimit + 1;
  const [facts, products, orders, visits, credits, snapshots, recommendations] = await Promise.all([
    readAccountingFacts(tx, "", asOf, take),
    tx.product.findMany({ take, select: productSelect, orderBy: { id: "asc" } }),
    tx.order.findMany({ take, select: orderSelect, orderBy: [{ orderDate: "desc" }, { id: "desc" }] }),
    tx.showVisit.findMany({ take, select: visitSelect, orderBy: [{ visitDate: "desc" }, { id: "desc" }] }),
    tx.supplierCredit.findMany({
      take, select: { id: true, sourceOrderId: true, originalAmount: true, remainingAmount: true, createdAt: true },
      orderBy: { id: "asc" },
    }),
    // The normal history GET upserts today's position. Only read persisted observations here.
    tx.businessPositionSnapshot.findMany({
      where: { snapshotDate: { gte: new Date(detailFrom), lte: new Date(asOf) } },
      orderBy: { snapshotDate: "asc" },
      select: {
        snapshotDate: true, snapshotAt: true, totalBusinessFunds: true, sealedFunds: true, singlesFunds: true,
        supplierCreditBalance: true, sealedInventoryCost: true, sealedInventoryOnHandCost: true,
        sealedInventoryInboundCost: true, singlesInventoryValue: true, totalBusinessValue: true,
        sealedExpectedRetail: true, expectedPricingComplete: true, missingExpectedPriceProducts: true,
        missingExpectedPriceUnits: true,
      },
    }),
    loadReinvestment(tx, 30, asOf),
  ]);
  const sizes = [products, orders, visits, credits, ...Object.values(facts)].map(rows => rows.length);
  const lines = facts.sales.reduce((sum, sale) => sum + sale.lines.length, 0);
  if (Math.max(...sizes, lines) > rowLimit) throw new ExportLimit();
  return { facts, products, orders, visits, credits, snapshots, recommendations };
}

export type BusinessData = Awaited<ReturnType<typeof readBusinessData>>;
export type Product = BusinessData["products"][number];
export type Visit = BusinessData["visits"][number];
