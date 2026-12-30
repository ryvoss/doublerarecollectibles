import type { PrismaClient } from "../../generated/prisma/client";
import type { ReinvestmentItem, ReinvestmentReport } from "../../shared/reinvestment";
import { latestSinglesValuation } from "../services/businessPosition";
import { businessDate } from "./loadReinvestment";
import { salesTrend } from "./reinvestment";
import { cents, money } from "./accounting";
import { day, dollars, iso, movements, periodPerformance, planningPeriods, sum, timeSeries } from "./biPeriods";
import { inventoryAnalysis } from "./biInventory";
import { showAnalysis } from "./biShows";
import { readBusinessData, detailLimit, ExportLimit, type BusinessData } from "./businessIntelligenceData";

const businessContext = {
  provenance: "Owner-provided planning assumptions, independent of recorded results",
  focus: "Simplified Chinese Pokémon sealed products", typicalSealedProducts: [12, 15],
  primaryChannel: "Card shows", targetShowsPerWeek: 1, typicalShowRevenue: 2000,
  strongWeekendRevenue: [4000, 5000], targetAverageShowRevenue: [2500, 3000],
  historicalGrossMargin: 0.24, supplierLeadDays: [3, 4],
  priority: "Improve liquidity and inventory capital efficiency",
  objective: "Expand variety without proportionally increasing inventory investment",
  recording: "Show product sales are often consolidated across customers.",
  decisions: ["profitability", "turnover", "liquidity", "capital efficiency", "low operational effort"],
} as const;

function investmentRow(item: ReinvestmentItem) {
  const {
    productId, grade, score, eligible, action, actionable, reasons, scoreBreakdown,
    projectedStockNeed, onHand, inbound, reorderPoint, units30, unitsPrevious60, revenue, cogs,
    grossProfit, grossMargin, profitEfficiency, sellThrough, dailyVelocity30, dailyVelocityPrevious60,
    trendRatio, trend, daysOnHand, projectedDaysSupply, daysSinceLastSale, transactions30, sellingDays30,
    historyDays, forecast, safetyStock, targetStock, calculatedNeed, recommendedUnits, buyRange, caseNote,
  } = item;
  return {
    productId, grade, score, eligible, action, actionable, reasons, scoreBreakdown: {
      velocity: scoreBreakdown.velocity, profitEfficiency: scoreBreakdown.profitEfficiency,
      sellThrough: scoreBreakdown.sellThrough, stockNeed: scoreBreakdown.stockNeed, recency: scoreBreakdown.recency,
    },
    projectedStockNeed, onHand, inbound, reorderPoint, units30, unitsPrevious60, revenue, cogs, grossProfit,
    grossMargin, profitEfficiency, sellThrough, dailyVelocity30, dailyVelocityPrevious60, trendRatio, trend,
    trendMultiplier: salesTrend(units30, unitsPrevious60).multiplier,
    daysOnHand, projectedDaysSupply, daysSinceLastSale, transactions30, sellingDays30, historyDays, forecast,
    safetyStock, targetStock, calculatedNeed, recommendedUnits, buyRange: { min: buyRange.min, max: buyRange.max },
    caseNote: caseNote && { cases: caseNote.cases, units: caseNote.units, unitsPerCase: caseNote.unitsPerCase },
  };
}

function calendar(report: ReinvestmentReport) {
  return {
    basis: "calendar" as const,
    costReviewProductIds: report.items.filter(item => item.reasons.includes("COST_REVIEW")).map(item => item.productId),
    insufficientHistoryProductIds: report.items.filter(item => !item.eligible).map(item => item.productId), asOf: report.asOf, currentFrom: report.currentFrom, previousFrom: report.previousFrom,
    horizonDays: report.horizon, recentDays: 30, priorDays: 60,
    topProductIds: report.topOpportunities.map(item => item.productId),
    items: report.items.map(investmentRow),
  };
}

function balances(data: BusinessData) {
  const { funds } = data.facts;
  const singles = funds.filter(fund => fund.source === "SINGLES");
  const sealed = funds.filter(fund => fund.source === "SEALED");
  const location = (value: "CASH" | "DIGITAL" | null) =>
    sum(singles.filter(f => f.location === value), f => f.amount);
  return {
    total: sum(funds, f => f.amount), sealed: sum(sealed, f => f.amount),
    singles: sum(singles, f => f.amount), singlesCash: location("CASH"), singlesDigital: location("DIGITAL"),
    singlesUnallocated: location(null), sealedCash: null, sealedDigital: null,
    supplierCredit: sum(data.credits, credit => credit.remainingAmount),
    unrestrictedBuyingPower: null, processorSettlements: null, ownerDraws: null, liabilities: null,
    transfers: null, outstandingInterest: null, verifiedBankBalance: null,
    byType: movements(funds),
  };
}

function observation(row: BusinessData["snapshots"][number]) {
  return {
    date: day(row.snapshotDate), observedAt: iso(row.snapshotAt),
    sealedFunds: dollars(row.sealedFunds), singlesFunds: dollars(row.singlesFunds),
    totalFunds: dollars(row.totalBusinessFunds), credit: dollars(row.supplierCreditBalance),
    sealedCost: dollars(row.sealedInventoryCost), onHandCost: dollars(row.sealedInventoryOnHandCost),
    inboundCost: dollars(row.sealedInventoryInboundCost), singlesValue: dollars(row.singlesInventoryValue),
    totalBusinessValue: dollars(row.totalBusinessValue), expectedRetail: dollars(row.sealedExpectedRetail),
    pricingComplete: row.expectedPricingComplete, missingPriceProducts: row.missingExpectedPriceProducts,
    missingPriceUnits: row.missingExpectedPriceUnits,
  };
}

const metricDefinitions = {
  recordedRevenue: "Accounting revenue includes sealed and matched actual pack receipts. Zero recorded activity is scoped to available history. Missing pack revenue, incomplete opportunities and unknown denominators are flagged separately.",
  precision: "Stored USD inputs and totals are expressed to cents. Landed unit amounts retain six decimals. Saved recommendation metrics and calculated averages use numeric values, with fractions for margins.",
  scope: "All surviving recorded sales by saleDate, including standalone and open-visit sales. Visit analysis uses finalized visitDate only. Never add these overlapping scopes.",
  money: "USD decimal strings for stored money and sums. Unit averages and ratios are derived. Reinvestment and existing performance outputs retain their native numeric units. Ratios are fractions, 0.24 means 24%.",
  accounting: "Recognized sealed revenue plus finalized pack actuals with sold cost. COGS uses FIFO allocations plus recognized pack cost. Gross profit minus current nonvoid expenses gives net operating profit. Singles, giveaway and damage results excluded.",
  inventory: "Physical = received less sold and converted. Owned = physical + purchased but unreceived. Cost deducts FIFO and conversion allocations. Business position includes residual packs once. Pack units and sealed units differ.",
  projections: "Saved expected price times units, less matched remaining basis. Complete includes inbound. Blank excludes revenue and corresponding cost from profit. Zero is priced. No current price is used for historical profit.",
  purchasing: "Finalized sellable quantities use order date and current amended lines. Draft quantities are uncommitted. Accounting purchases use posting dates and credit settlements. Inventory cash paid is net of corrections and refunds. Receiving reclassifies owned basis only.",
  receipts: "Recorded positive receipts differ from net received after reclassification. Order-to-receipt days use dated order and positive receipt event, not supplier transit time or age of unsold units.",
  efficiency: "Realized gross profit / recorded COGS measures sold-cost efficiency. Calendar sell-through = units30 / (units30 + current physical units). No historical average inventory denominator.",
  shows: "Group surviving sealed lines once per SKU and finalized visit. Recognized packs use actual revenue with cost. Averages include all closed visits, including empty ones. Missing SKU lines say nothing about physical exposure. Standalone and open sales stay separate.",
  singles: "Cash and digital closeout postings reconcile ledger balances. Ending minus starting balances and valuation movements are changes in position. No recorded card-level sales or realized margin.",
  funds: "Signed postings by recorded type. Contributions, credits and inventory purchases are excluded from revenue. Net movement includes linked postings once. COGS and expenses are not deducted from Funds again.",
  trends: "Monday weeks and calendar months clipped at the rolling detail bounds. Persisted snapshots only, never carried forward. Current stock and balances are point-in-time observations.",
  recommendations: "Existing Reinvestment Insights for active sellable sealed products, all channels, calendar days. Counts may consolidate customers. Receipts and sales cannot establish continuous show availability.",
};

export function buildIntelligence(data: BusinessData, cutoff: Date, generatedAt = new Date()) {
  const asOf = businessDate(cutoff);
  const { detailFrom, windows } = planningPeriods(asOf);
  const series = timeSeries(data, asOf, detailFrom);
  const { inventory, products, purchasing, batchIssues } = inventoryAnalysis(data, series.standard, asOf, detailFrom);
  const shows = showAnalysis(data, asOf, detailFrom);
  const funds = balances(data);
  const valuation = latestSinglesValuation(data.visits.filter(v => v.status === "ACTIVE" ||
    (v.status === "FINALIZED" && v.endingSinglesValue !== null)));
  const periods = series.standard.map(row => ({ key: row.key, ...periodPerformance(row) }));
  const lifetime = periods.find(p => p.key === "lifetime")!;
  const dates = [
    ...data.facts.sales.map(s => day(s.saleDate)), ...data.facts.funds.map(f => day(f.transactionDate)),
    ...data.facts.expenses.map(e => day(e.date)), ...data.facts.packSnapshots.map(p => day(p.showVisit.visitDate)),
    ...data.facts.creditAmendments.map(a => day(a.createdAt)),
  ].sort();
  const firstFinancialDate = dates[0] ?? null;
  const orderDates = data.orders.map(order => day(order.orderDate));
  const historyDates = [
    ...dates, ...orderDates, ...data.visits.map(v => day(v.visitDate)),
    ...data.snapshots.map(row => day(row.snapshotDate)),
    ...data.products.flatMap(p => p.inventoryBatches.flatMap(b => b.receiptEvents.map(e => day(e.occurredAt)))),
  ].filter(date => date <= asOf).sort();
  const earliest = historyDates[0] ?? null;
  const firstVisit = data.visits.filter(v => v.status === "FINALIZED" && day(v.visitDate) <= asOf).at(-1);
  const discrepancies = data.facts.sales.flatMap(sale => sale.lines.filter(line =>
    sum(line.allocations, allocation => allocation.totalCost) !== dollars(line.cogs) ||
    cents(line.revenue) - cents(line.cogs) !== cents(line.grossProfit)).map(line => line.id));
  const unpriced = products.filter(p => p.stock.owned > 0 && p.expectations.missingPrice).map(p => p.productId);

  const incompleteReceipts = products.flatMap(p => p.incompleteReceiptBatchIds);
  const credits = funds.supplierCredit;
  const recordedValue = valuation ? money(cents(funds.total) + cents(inventory.businessPositionIncludingPacks.ownedCost!)
    + cents(credits) + cents(valuation.value.toFixed(2))) : null;
  const missingPackCosts = data.facts.packSnapshots.filter(s => s.estimatedCogs === null && (s.packsSold ?? 0) > 0);
  return {
    metadata: {
      businessName: "Double Rare Collectibles", schemaVersion: "1.0.0" as const, generatedAt: generatedAt.toISOString(),
      asOfTimestamp: cutoff.toISOString(), asOf, currency: "USD", timezone: "America/Chicago",
      dateSemantics: "Chicago business today. Inclusive YYYY-MM-DD keys using Accounting UTC dates. Current positions use the transaction snapshot, including all posted balances.",
      periods: windows.map(w => ({ key: w.key, from: w.from, to: asOf,
        earliestObserved: historyDates.find(date => !w.from || date >= w.from) ?? null,
        firstFinancialDateInWindow: dates.find(date => !w.from || date >= w.from) ?? null,
        startsBeforeRecordedActivity: !firstFinancialDate || (w.from !== null && w.from < firstFinancialDate) })),
      detailFrom, detailTo: asOf, earliestRecordedDate: earliest, firstFinancialDate, firstFinalizedVisitDate: firstVisit ? day(firstVisit.visitDate) : null,
      firstOrderDate: orderDates.sort()[0] ?? null,
      inputCounts: {
        sales: data.facts.sales.length, finalizedPackSnapshots: data.facts.packSnapshots.length,
        postings: data.facts.funds.length, expenses: data.facts.expenses.length, orders: data.orders.length,
        visits: data.visits.length, catalog: data.products.length,
      },
      scope: "Current recorded position, calendar sales and Accounting, finalized shows, purchases and persisted observations",
      detailLimit, sourceRevision: null,
      omissions: {
        finalizedVisits: shows.omittedVisits, plannedVisits: shows.omittedUpcoming,
        orders: purchasing.omittedOrders, receipts: purchasing.omittedReceipts,
      },
      limitations: ["Current corrected facts, no historical SKU balances", "Planning scenarios are estimates", "Recorded history may start after operations began"],
    },
    businessContext,
    businessOverview: {
      lifetimeRecorded: lifetime.accounting, coverage: "Sealed plus recognized packs less recorded operating expenses",
      recordedFunds: funds.total, supplierCredit: credits, totalBusinessValue: recordedValue,
      singlesValuation: valuation?.value ?? null, currentSealed: inventory.complete,
    },
    financialPerformance: periods, inventory, products, shows, purchasing, funds,
    singles: {
      value: valuation?.value ?? null, recordedAt: iso(valuation?.recordedAt ?? null), source: valuation?.source ?? null,
      funds: funds.singles, cash: funds.singlesCash, digital: funds.singlesDigital, unallocated: funds.singlesUnallocated,
      cardCostBasis: null, grossRevenue: null, realizedProfit: null, turnover: null, tradeProfit: null,
    },
    recommendations: calendar(data.recommendations),
    historicalTrends: {
      weekly: series.weekly.map(periodPerformance), monthly: series.monthly.map(periodPerformance),
      savedPositions: data.snapshots.map(observation),
    },
    dataQuality: {
      liabilities: { status: "not_tracked", payableBalance: null, unrestrictedPurchaseBudget: null },
      salesCapture: { status: "partial", customerCount: null, reason: "Consolidated SKU entries can represent multiple buyers. Sale IDs are posting references." },
      definitions: {
        recorded: "Persisted observation", derived: "Calculation from recorded facts", estimated: "Planning value",
        partial: "Known coverage gap", not_tracked: "No reliable record", insufficient_data: "Insufficient observations",
        unreconciled: "No external settlement verification",
      },
      scope: { status: firstFinancialDate ? "recorded" : "insufficient_data", firstFinancialDate },
      income: { status: lifetime.packs.complete && !discrepancies.length ? "derived" : "partial",
        excludes: ["Singles realized results", "tax liabilities", "bank settlements", "unrecorded expenses"] },
      supplier: { status: "not_tracked", supplierDiscounts: null, volumeBreaks: null },
      missingFinalizedPackCosts: missingPackCosts.map(s => s.id),
      allocationQuantities: "Accounting rejects incomplete FIFO quantities. Exceptions below concern monetary reconciliation.",
      periods: periods.filter(p => !p.packs.complete).map(p => p.key),
      projections: { status: unpriced.length ? "partial" : "estimated", unpricedProductIds: unpriced },
      packs: { status: lifetime.packs.complete ? "recorded" : "partial", missingActualIds: lifetime.packs.missingActualIds,
        exceptions: lifetime.packs.exceptionIds },
      receipts: { status: incompleteReceipts.length ? "partial" : "recorded", incompleteBatchIds: incompleteReceipts },
      validation: { status: discrepancies.length || batchIssues.length ? "partial" : "derived",
        inconsistentSaleLineIds: discrepancies, inconsistentBatchIds: batchIssues },
      history: { status: "partial", persistedObservations: data.snapshots.length, averageInventoryCapital: null },
      funds: { status: "unreconciled", reason: "Bank liquidity, liabilities, processor settlements and unrestricted spend are unknown." },
      showDemand: { status: "not_tracked", reason: "No sealed visit manifest or reliable opening, closing or confirmed stockout counts. Sales can be consolidated." },
      singles: { status: "not_tracked", reason: "Only periodic values and ledger balances support Singles analysis." },
      recommendations: { status: "derived", reason: "Calendar sales from all channels. No event opportunity denominator or supplier ETA." },
      timing: { status: "not_tracked", expectedArrivals: null, supplierLeadTime: null },
    },
    metricDefinitions,
  };
}

// The structural contract is inferred from the explicit versioned projection, never a model payload.
export type BusinessIntelligenceV1 = ReturnType<typeof buildIntelligence>;

export async function generateBusinessIntelligence(database: Pick<PrismaClient, "$transaction">) {
  const { data, cutoff } = await database.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const [clock] = await tx.$queryRaw<{ cutoff: Date }[]>`SELECT transaction_timestamp() AS cutoff`;
    const cutoff = clock.cutoff;
    const asOf = businessDate(cutoff);
    const { detailFrom } = planningPeriods(asOf);
    return { data: await readBusinessData(tx, asOf, detailFrom), cutoff };
  }, { isolationLevel: "RepeatableRead", timeout: 30_000 });
  return buildIntelligence(data, cutoff);
}

export function serializeBusinessIntelligence(report: BusinessIntelligenceV1) {
  const payload = JSON.stringify(report, (_key, value) => {
    if (value === undefined || (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value))) {
      throw new Error("Unavailable or unsafe data");
    }
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Invalid numeric value");
    return value;
  }, 2);
  if (Buffer.byteLength(payload) > 16 * 1024 * 1024) throw new ExportLimit();
  return payload;
}
