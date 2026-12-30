import express from "express";
import request from "supertest";
import { createBusinessIntelligenceHandler } from "./businessIntelligenceHandler";
import test from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "../../generated/prisma/client";
import { buildIntelligence, generateBusinessIntelligence, serializeBusinessIntelligence } from "./businessIntelligence";
import type { BusinessData } from "./businessIntelligenceData";
import { accountingFromFacts } from "./accounting";
import { planningPeriods, shift } from "./biPeriods";
import { businessDate } from "./loadReinvestment";

const dec = (n: number) => new Prisma.Decimal(n);
const today = new Date("2026-12-30T12:00:00Z");
const date = new Date("2026-12-29T00:00:00Z");
const privateValue = "PRIVATE_CONTACT_TOKEN_NEVER_EXPORT";
const privateFields = { notes: privateValue, customerEmail: privateValue, passwordHash: privateValue, supplierName: privateValue };

function example() {
  const product = {
    id: 7, type: "SEALED", name: "Sample", itemId: "CASE-7", active: false, sellable: true, unitType: "BOX",
    parentProductId: null, quantityPerParent: null, expectedSalePrice: dec(0), defaultPackPrice: null, reorderPoint: 3,
    ...privateFields, publicPrice: dec(99999),
    inventoryBatches: [{
      id: 2, orderLineId: 3, quantityPurchased: 10, quantityReceived: 8, quantitySold: 4, quantityConverted: 1,
      landedCost: dec(100), landedUnitCost: dec(10),
      saleAllocations: [{ totalCost: dec(40) }], packPoolAllocations: [{ totalCost: dec(10) }],
      receiptEvents: [{ id: 3, occurredAt: date, type: "RECEIVED", quantityDelta: 8 }],
    }],
    packPoolsAsSource: [{ id: 3, packsRemaining: 5, remainingCostBasis: dec(5) }],
  };
  const visit = {
    id: 2, showId: 1, show: { name: "Venue", ...privateFields }, visitDate: date, status: "FINALIZED",
    startedAt: date, finalizedAt: today, startingSinglesValue: dec(8), endingSinglesValue: dec(9.99),
    startingCash: dec(10), endingCash: dec(11), startingDigital: dec(5), endingDigital: dec(0), ...privateFields,
  };
  const sale = (id: number, showVisitId: number | null) => ({
    id, saleNumber: "SALE-" + id, showVisitId, saleDate: date, createdAt: date, paymentMethod: "CASH", ...privateFields,
    lines: [{ id, saleId: id, productId: 7, quantity: 1, revenue: dec(12.01), cogs: dec(10), grossProfit: dec(2.01),
      allocations: [{ quantity: 1, totalCost: dec(10) }] }],
  });
  const posting = {
    type: "SEALED_SALE", source: "SEALED", location: null, createdAt: date, transactionDate: date, amount: dec(12.01),
    orderId: null, saleId: null, orderAmendment: null, orderCorrection: null, showVisitId: null, businessExpenseId: null,
    note: privateValue, showPackSnapshotId: null,
  };
  const data = {
    products: [product],
    orders: [{
      ...privateFields, id: 2, status: "FINALIZED", orderNumber: "ORD-12", orderDate: date, finalizedAt: today,
      shippingCost: dec(10), tariffCost: dec(0), otherCost: dec(0), adjustment: dec(0), inTransitAt: null,
      lines: [{ id: 3, purchasedProductId: 7, sellableProductId: 7, quantityPurchased: 10, sellableQuantity: 10,
        productCost: dec(90), landedCost: dec(100), landedUnitCost: dec(10) }],
      creditApplications: [{ supplierCreditId: 1, createdAt: date, amountApplied: dec(20) }], amendments: [],
    }],
    visits: [visit, { ...visit, id: 4 }, { ...visit, id: 5, status: "ACTIVE", finalizedAt: null },
      { ...visit, id: 6, status: "PLANNED", finalizedAt: null }],
    facts: {
      sales: [sale(1, 2), sale(2, 2), sale(3, null), sale(4, 5)],
      funds: [
        { ...posting, id: 1, saleId: 1, amount: dec(10) },
        { ...posting, id: 2, type: "MANUAL_ADJUSTMENT", note: "Corrected SALE-1 (Sale ID 1): revenue delta", amount: dec(2.01) },
        { ...posting, id: 3, type: "ORDER_PURCHASE", orderId: 2, amount: dec(-80), order: { creditApplications: [{ amountApplied: dec(20) }] } },
        { ...posting, id: 4, type: "PERSONAL_CONTRIBUTION", amount: dec(100) },
        { ...posting, id: 5, type: "BUSINESS_EXPENSE", businessExpenseId: 9, amount: dec(-3) },
      ],
      expenses: [{ id: 9, date, amount: dec(3), category: "Other", description: privateValue, paidFrom: "SEALED", createdAt: date, version: 1 }],
      creditAmendments: [], packSnapshots: [],
    },
    credits: [], snapshots: [],
    recommendations: { asOf: "2026-12-30", horizon: 30, currentFrom: "2026-12-01", previousFrom: "2026-10-02",
      items: [], topOpportunities: [] },
  };
  return data as unknown as BusinessData;
}

test("consolidated sales, finalized visits, scope, corrections, FIFO and capital agree", () => {
  const data = example();
  const report = buildIntelligence(data, today);
  const period = report.financialPerformance[0];
  const ledger = accountingFromFacts(data.facts, "", "2026-12-30");
  assert.deepEqual(period.accounting, { ...ledger.summary, grossMargin: 8.04 / 48.04 });
  assert.equal(period.accounting.revenue, "48.04");
  assert.equal(period.accounting.cogs, "40.00");
  assert.equal(period.accounting.expenses, "3.00");
  assert.equal(period.accounting.inventoryPurchases, "100.00");
  assert.equal(period.accounting.inventoryCashPaid, "80.00");
  assert.equal(period.accounting.netOperatingProfit, "5.04");
  assert.equal(period.accounting.netCashMovement, "29.01");
  assert.equal(report.shows.visits.length, 2);
  const visit = report.shows.visits.find(v => v.visitId === 2)!;
  assert.equal(visit.products.length, 1);
  assert.equal(visit.products[0].units, 2);
  assert.equal(visit.products[0].revenue, "24.02");
  assert.equal(visit.singles.valuationChange, "1.99");
  assert.equal(report.shows.recurring[0].recorded.averageRevenuePerVisit, 12.01);
  assert.equal(report.shows.availability.confirmedStockouts, null);
  assert.equal(report.shows.visits.find(v => v.visitId === 4)?.products.length, 0);
  assert.equal(report.shows.standalone.unitsSold, 1);
  assert.equal(report.shows.linkedOutsideFinalizedScope.unitsSold, 1);
  assert.equal(report.products[0].active, false);
  assert.equal(report.products[0].stock.owned, 5);
  assert.equal(report.inventory.onHand.cost, "30.00");
  assert.equal(report.inventory.complete.cost, "50.00");
  assert.equal(report.inventory.businessPositionIncludingPacks.ownedCost, "55.00");
  assert.equal(report.inventory.complete.grossProfit, "-50.00");
  assert.equal(report.products[0].expectations.savedPrice, "0.00");
  assert.equal(report.purchasing.receipts[0].orderId, 2);
  assert.equal(report.purchasing.inboundOrderIds[0], 2);
  assert.equal(report.metadata.schemaVersion, "1.0.0");
  const json = serializeBusinessIntelligence(report);
  assert.doesNotMatch(json, /PRIVATE_CONTACT_TOKEN|passwordHash|customerEmail|supplierName|publicPrice|99999\.00|SALE-1|paymentAccount|\bnotes?"/);
  assert.equal(JSON.parse(json).metadata.asOf, "2026-12-30");
});

test("missing, explicit zero and negative values keep their own semantics", () => {
  const data = example();
  data.products[0].expectedSalePrice = null;
  data.products[0].inventoryBatches[0].receiptEvents = [];
  const report = buildIntelligence(data, today);
  assert.equal(report.inventory.onHand.revenue, null);
  assert.equal(report.inventory.onHand.grossProfit, null);
  assert.equal(report.products[0].firstRecordedReceipt, null);
  assert.equal(report.dataQuality.receipts.status, "partial");
  assert.deepEqual(report.dataQuality.projections.unpricedProductIds, [7]);
  assert.equal(report.inventory.complete.cost, "50.00");
  assert.throws(() => serializeBusinessIntelligence({
    ...report, singles: { ...report.singles, value: NaN },
  }));
});

test("business day, leap day, inclusive windows and clipped Monday weeks cover the boundary once", () => {
  assert.equal(businessDate(new Date("2026-01-01T05:55:00Z")), "2025-12-31");
  assert.equal(businessDate(new Date("2026-07-01T05:00:00Z")), "2026-07-01");
  assert.equal(planningPeriods("2024-02-29").detailFrom, "2023-03-01");
  const data = example();
  const asOf = "2026-01-01";
  data.facts.sales = [0, -29, -30, -59, -60, -89, -90, -500].map((days, i) =>
    ({ ...data.facts.sales[0], id: i + 1, saleDate: new Date(shift(asOf, days)) }));
  const report = buildIntelligence(data, new Date(asOf + "T12:00:00Z"));
  assert.deepEqual(report.financialPerformance.map(p => p.sealed.unitsSold), [2, 4, 6, 1, 8]);
  for (const rows of [report.historicalTrends.weekly, report.historicalTrends.monthly]) {
    assert.equal(rows.reduce((count, row) => count + row.sealed.unitsSold, 0), 7);
    assert.equal(rows.at(-1)?.to, asOf);
    assert.equal(rows[0].from, "2025-01-02");
  }
});

// Synthetic transaction exposes only reads. Any snapshot upsert, delegate mutation or unexpected SQL fails.
function fixtureDatabase(size: number) {
  const input = example();
  const reads: string[] = [];
  const allow = (table: string, result: unknown[]) => ({
    findMany: async () => { reads.push(table); return result; },
  });
  const tx = {
    $executeRaw: async (sql: TemplateStringsArray) => { assert.equal(sql.join(""), "SET TRANSACTION READ ONLY"); },
    $queryRaw: async (sql: TemplateStringsArray) => {
      assert.match(sql.join(""), /SELECT transaction_timestamp/);
      return [{ cutoff: today }];
    },
    sale: allow("sale", Array.from({length: size}, (_, i) => ({ ...input.facts.sales[0], id: i + 1, showVisitId: 2 }))),
    saleLine: allow("saleLine", []), fundEntry: allow("fundEntry", []), businessExpense: allow("businessExpense", []),
    orderAmendment: allow("orderAmendment", []), showPackSnapshot: allow("showPackSnapshot", []),
    product: { findMany: async (query: {where?: unknown}) => { reads.push("product"); return query.where ? [] : input.products; } },
    order: allow("order", input.orders), showVisit: allow("showVisit", input.visits), supplierCredit: allow("supplierCredit", []),
    businessPositionSnapshot: allow("businessPositionSnapshot", []),
  };
  const db = { $transaction: async (read: (client: typeof tx) => Promise<unknown>, options: { isolationLevel: string }) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return read(tx);
  }} as unknown as Parameters<typeof generateBusinessIntelligence>[0];
  return { db, reads };
}

test("read-only fixture has constant bulk reads, no history capture and bounded JSON", async () => {
  const small = fixtureDatabase(1);
  await generateBusinessIntelligence(small.db);
  const large = fixtureDatabase(1_000);
  const start = performance.now();
  const result = await generateBusinessIntelligence(large.db);
  const payload = serializeBusinessIntelligence(result);
  assert.deepEqual(large.reads, small.reads);
  assert.equal(large.reads.filter(x => x === "businessPositionSnapshot").length, 1);
  assert.equal(result.historicalTrends.savedPositions.length, 0);
  assert.equal(result.financialPerformance[0].sealed.unitsSold, 1000);
  assert.equal(result.recommendations.horizonDays, 30);
  assert.equal(result.funds.total, "0.00");
  assert.ok(Buffer.byteLength(payload) < 512_000);
  console.info("Synthetic BI fixture", { sales: 1000, reads: large.reads.length,
    bytes: Buffer.byteLength(payload), milliseconds: Math.round(performance.now() - start) });
});

test("download response has an attachment allowlist and rejects concurrent work before the loader", async () => {
  const app = express();
  const report = buildIntelligence(example(), today);
  let calls = 0;
  let release!: () => void;
  let notify!: () => void;
  const started = new Promise<void>(resolve => { notify = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  app.get("/report", createBusinessIntelligenceHandler(async () => {
    calls++;
    notify();
    await gate;
    return report;
  }));
  const first = request(app).get("/report").then(response => response);
  await started;
  try {
    await request(app).get("/report").expect(429);
    assert.equal(calls, 1);
  } finally { release(); }
  const response = await first;
  assert.equal(response.status, 200);
  assert.equal(response.headers["cache-control"], "private, no-store");
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.match(response.headers["content-type"], /^application\/json/);
  assert.match(response.headers["content-disposition"], /^attachment; filename="[a-z-]+-2026-12-30[.]json"$/);
  assert.equal(response.body.metadata.schemaVersion, "1.0.0");
  assert.doesNotMatch(response.text, /PRIVATE_CONTACT|customerEmail|passwordHash|supplierName|\.env/);
  await request(app).get("/report").expect(200);
});

test("pack receipts, known zero, declared-only sales and a tender discrepancy follow Accounting", () => {
  const data = example();
  const rows = [5, null, 0].map((value, i) => ({
    id: 70 + i, showVisitId: 2, sourceBoxProductId: i + 7, showVisit: { visitDate: date, showId: 1, show: { name: "Venue" } },
    sourceBoxProduct: { id: i + 7, name: "Sample", itemId: "BOX", defaultPackPrice: null },
    packDisplayName: privateValue, startingPacks: 2, addedPacks: 0, endingPacks: 1, giveaways: 0, damaged: 0, packsSold: 1,
    declaredValuePerPack: dec(99), declaredSalesValue: dec(99), estimatedCogs: dec(2), giveawayCostBasis: dec(0),
    damagedCostBasis: dec(0), actualRevenue: value === null ? null : dec(value),
    actualCashRevenue: value === null ? null : dec(value), actualDigitalRevenue: value === null ? null : dec(0),
    actualGrossProfit: value === null ? null : dec(value - 2), actualGrossMargin: null, finalizedAt: today,
    fundEntries: [] as BusinessData["facts"]["packSnapshots"][number]["fundEntries"],
  }));
  data.facts.packSnapshots = rows as BusinessData["facts"]["packSnapshots"];
  const report = buildIntelligence(data, today);
  const period = report.financialPerformance[0];
  assert.equal(period.packs.actualRevenue, 5);
  assert.equal(period.packs.declaredValue, 297);
  assert.equal(period.packs.recognizedCogs, "4.00");
  assert.deepEqual(period.packs.missingActualIds, [71]);
  assert.equal(period.packs.unmatchedSoldCost, "2.00");
  assert.equal(period.accounting.revenue, "53.04");
  assert.equal(period.accounting.cogs, "44.00");
  assert.equal(period.accounting.grossProfit, "9.04");
  assert.equal(period.packs.complete, false);
  assert.equal(period.packs.exceptionIds.length, 2);
  assert.doesNotMatch(serializeBusinessIntelligence(report), /PRIVATE_CONTACT/);
});

test("saved historical observations remain dated and explicit zero values survive", () => {
  const data = example();
  data.snapshots = [{
    snapshotDate: date, snapshotAt: date, totalBusinessFunds: dec(61), sealedFunds: dec(60), singlesFunds: dec(1),
    supplierCreditBalance: dec(0), sealedInventoryCost: dec(14), sealedInventoryOnHandCost: dec(14),
    sealedInventoryInboundCost: dec(0), singlesInventoryValue: null, totalBusinessValue: null, sealedExpectedRetail: dec(0),
    expectedPricingComplete: false, missingExpectedPriceProducts: 1, missingExpectedPriceUnits: 1, ...privateFields,
  }];
  const result = buildIntelligence(data, today);
  const [saved] = result.historicalTrends.savedPositions;
  assert.equal(saved.date, "2026-12-29");
  assert.equal(saved.sealedCost, "14.00");
  assert.equal(saved.singlesValue, null);
  assert.equal(saved.inboundCost, "0.00");
  assert.equal(result.historicalTrends.savedPositions.length, 1);
  assert.doesNotMatch(serializeBusinessIntelligence(result), /PRIVATE_CONTACT/);
});

test("a broken FIFO quantity cannot be exported as a reliable zero cost", () => {
  const data = example();
  data.facts.sales[0].lines[0].allocations = [];
  assert.throws(() => buildIntelligence(data, today), /allocation/i);
});
