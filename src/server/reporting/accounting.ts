import type { Prisma } from "../../generated/prisma/client";
import type { AccountingReport, Expense, LedgerRow, PackAccounting, PaidFrom } from "../../shared/accounting";
import { packPerformanceSnapshotSelect } from "./packPerformance";
import { paidFromLabels, selectLedger } from "../../shared/accounting";
// Monetary sums stay in integer cents; no price-based COGS reconstruction.
export const cents = (value: {toString():string} | string) => BigInt(value.toString().replace(/^(.*?)(?:\.(\d{1,2}))?$/, (_all,whole,frac) => whole + (frac ?? "").padEnd(2,"0")));
export const money = (value: bigint) => `${value < 0n ? "-" : ""}${(value < 0n ? -value : value)/100n}.${String((value < 0n ? -value : value)%100n).padStart(2,"0")}`;
export async function loadAccounting(tx: Prisma.TransactionClient, from: string, to: string): Promise<AccountingReport> {
  const facts = await readAccountingFacts(tx, from, to);
  return accountingFromFacts(facts, from, to);
}

// Reports that need multiple windows can partition one consistent set of facts.
export async function readAccountingFacts(tx: Prisma.TransactionClient, from: string, to: string, take?: number) {
  const dates = {...(from ? {gte:new Date(from)} : {}),...(to ? {lt:new Date(Date.parse(to)+86400000)} : {})};
  const [sales, funds, expenses, creditAmendments, packSnapshots] = await Promise.all([
    tx.sale.findMany({
      take, where: { saleDate: dates },
      select: {
        id: true, saleNumber: true, saleDate: true, createdAt: true, showVisitId: true, paymentMethod: true,
        lines: { select: {
          id: true, saleId: true, productId: true, quantity: true, revenue: true, cogs: true, grossProfit: true,
          allocations: { select: { quantity: true, totalCost: true } },
        } },
      },
    }),
    tx.fundEntry.findMany({
      take, where: { transactionDate: dates },
      select: {
        id: true, amount: true, transactionDate: true, createdAt: true, type: true, location: true,
        source: true, saleId: true, businessExpenseId: true, orderId: true, showVisitId: true,
        showPackSnapshotId: true, note: true,
        order: { select: { orderNumber: true, creditApplications: { select: { amountApplied: true } } } },
        orderCorrection: { select: { orderId: true } }, orderAmendment: { select: { orderId: true } },
      },
    }),
    tx.businessExpense.findMany({
      take, where: { date: dates, voidedAt: null },
      select: { id: true, date: true, description: true, category: true, amount: true, paidFrom: true, version: true, createdAt: true },
    }),
    tx.orderAmendment.findMany({
      take, where: { createdAt: dates, settlementType: "SUPPLIER_CREDIT" },
      select: { id: true, orderId: true, createdAt: true, settlementAmount: true, reason: true, order: { select: { orderNumber: true } } },
    }),
    tx.showPackSnapshot.findMany({
      take,
      where: { finalizedAt: { not: null }, showVisit: { status: "FINALIZED", visitDate: dates } },
      select: {
        ...packPerformanceSnapshotSelect,
        fundEntries: {
          where: { type: "PACK_SHOW_REVENUE" },
          select: { id: true, amount: true, source: true, location: true, showVisitId: true, transactionDate: true },
        },
      },
      orderBy: [{ showVisit: { visitDate: "asc" } }, { id: "asc" }],
    }),
  ]);
  return { sales, funds, expenses, creditAmendments, packSnapshots };
}

export type AccountingFacts = Awaited<ReturnType<typeof readAccountingFacts>>;

export function accountingFromFacts(
  { sales, funds, expenses, creditAmendments, packSnapshots }: AccountingFacts,
  from: string,
  to: string,
  includeLedger = true,
): AccountingReport {
  const rows: LedgerRow[] = [];
  // Show-sale corrections retain the original posting and append a documented delta.
  // Fold those deltas into the current Revenue row only when they reconcile exactly.
  const foldedCorrections = new Set<number>();
  const originals = new Map(funds.filter(fund=>fund.saleId !== null).map(fund=>[fund.saleId,fund]));
  const correctionsBySale = new Map<number, typeof funds>();
  let revenue=0n,cogs=0n,expenseTotal=0n,inventoryPurchases=0n,inventoryCashPaid=0n,netCashMovement=0n;
  const missingActuals: PackAccounting["missingActuals"] = [];
  const reconciliationExceptions: PackAccounting["reconciliationExceptions"] = [];
  const representedPackEntries = new Set<number>();
  const selectedPackIds = new Set(packSnapshots.map(snapshot => snapshot.id));
  let soldCostWithoutActuals = 0n, giveawayCost = 0n, damageCost = 0n;
  for (const snapshot of packSnapshots) {
    const visitDate = snapshot.showVisit.visitDate;
    const date = visitDate.toISOString().slice(0, 10);
    const label = `${snapshot.showVisit.show.name} · ${snapshot.packDisplayName}`;
    const id = `PACK-${snapshot.id}`;
    const soldCost = snapshot.estimatedCogs === null ? null : cents(snapshot.estimatedCogs);
    giveawayCost += cents(snapshot.giveawayCostBasis ?? "0");
    damageCost += cents(snapshot.damagedCostBasis ?? "0");
    if (snapshot.actualRevenue === null) {
      const packsSold = snapshot.packsSold ?? 0;
      if (packsSold > 0) {
        missingActuals.push({ snapshotId: snapshot.id, label, date, packsSold, soldCost: soldCost === null ? null : money(soldCost) });
        soldCostWithoutActuals += soldCost ?? 0n;
      }
      if (snapshot.fundEntries.length) reconciliationExceptions.push({ id, message: `${label} (${date}, snapshot #${snapshot.id}) has pack Funds postings but no recorded actual receipts.` });
      continue;
    }

    const actual = cents(snapshot.actualRevenue);
    const posted = snapshot.fundEntries.reduce((sum, entry) => sum + cents(entry.amount), 0n);
    const expectedCash = snapshot.actualCashRevenue === null ? null : cents(snapshot.actualCashRevenue);
    const expectedDigital = snapshot.actualDigitalRevenue === null ? null : cents(snapshot.actualDigitalRevenue);
    const cash = snapshot.fundEntries.filter(entry => entry.location === "CASH");
    const digital = snapshot.fundEntries.filter(entry => entry.location === "DIGITAL");
    // Closeout writes one posting per tender, including explicit zero postings.
    const matches = expectedCash !== null && expectedDigital !== null &&
      expectedCash + expectedDigital === actual && cash.length === 1 && digital.length === 1 &&
      snapshot.fundEntries.length === 2 && cents(cash[0].amount) === expectedCash &&
      cents(digital[0].amount) === expectedDigital && snapshot.fundEntries.every(entry =>
        entry.source === "SEALED" && entry.showVisitId === snapshot.showVisitId &&
        entry.transactionDate.toISOString().slice(0, 10) === date
      );
    if (!matches) reconciliationExceptions.push({
      id, message: `${label} (${date}, snapshot #${snapshot.id}) has missing or mismatched Funds postings. Recorded actuals $${money(actual)}, linked postings $${money(posted)}. Check the cash/digital amounts, visit and posting date.`,
    });
    if (soldCost === null) reconciliationExceptions.push({
      id: `${id}-COST`, message: `${label} (${date}, snapshot #${snapshot.id}) has no recorded sold-pack cost. Its receipts and cost are excluded from profitability pending review.`,
    });
    if (soldCost === null) continue;
    revenue += actual;
    cogs += soldCost;
    for (const entry of snapshot.fundEntries) representedPackEntries.add(entry.id);
    if (includeLedger) rows.push({
      id, sourceType: "PACK_SALE", sourceId: snapshot.id, date,
      createdAt: (snapshot.finalizedAt ?? visitDate).toISOString(), type: "Revenue",
      description: label, category: "Sales", amount: money(actual), paymentMethod: "Cash / Digital",
      referenceLabel: `Pack snapshot #${snapshot.id}`,
      detail: `Recorded Show pack receipts. Sold-pack COGS: $${money(soldCost)}.`,
    });
  }
  for (const fund of funds) {
    const match = fund.type === "MANUAL_ADJUSTMENT" ? /^Corrected SALE-\d+ \(Sale ID (\d+)\): revenue /.exec(fund.note ?? "") : null;
    if (match) {const id=Number(match[1]);const group=correctionsBySale.get(id) ?? [];group.push(fund);correctionsBySale.set(id,group);}
  }
  for (const sale of sales) {
    const original = originals.get(sale.id);
    const corrections = (correctionsBySale.get(sale.id) ?? []).filter(fund=>fund.note?.startsWith(`Corrected ${sale.saleNumber} (Sale ID ${sale.id}): revenue `));
    const currentRevenue = sale.lines.reduce((n,line)=>n+cents(line.revenue),0n);
    if (original && cents(original.amount)+corrections.reduce((n,fund)=>n+cents(fund.amount),0n) === currentRevenue) corrections.forEach(fund=>foldedCorrections.add(fund.id));
  }
  for (const sale of sales) {
    const amount=sale.lines.reduce((n,line)=>n+cents(line.revenue),0n);
    if (sale.lines.some(line=>line.allocations.reduce((n,allocation)=>n+allocation.quantity,0) !== line.quantity)) throw new Error("Sale allocation history is incomplete; accounting cannot report reliable COGS.");
    revenue+=amount; cogs+=sale.lines.reduce((n,line)=>n+line.allocations.reduce((a,allocation)=>a+cents(allocation.totalCost),0n),0n);
    if (includeLedger) rows.push({id:`SALE-${sale.id}`,sourceType:"SALE",sourceId:sale.id,date:sale.saleDate.toISOString().slice(0,10),createdAt:sale.createdAt.toISOString(),type:"Revenue",description:sale.saleNumber,category:"Sales",amount:money(amount),paymentMethod:sale.paymentMethod,referenceLabel:sale.saleNumber,detail:"Recorded sale revenue. Cost of goods sold is included only in profitability totals."});
  }
  for (const fund of funds) {
    const amount=cents(fund.amount); netCashMovement+=amount;
    if (fund.type === "PACK_SHOW_REVENUE" && (fund.showPackSnapshotId === null || !selectedPackIds.has(fund.showPackSnapshotId))) {
      reconciliationExceptions.push({ id: `FUND-${fund.id}`, message: `Pack Funds entry #${fund.id} has no matching finalized pack snapshot in the selected period. Check its snapshot link and visit date.` });
    }
    if (fund.saleId || fund.businessExpenseId || foldedCorrections.has(fund.id) || representedPackEntries.has(fund.id)) continue;
    const orderId=fund.orderId ?? fund.orderCorrection?.orderId ?? fund.orderAmendment?.orderId;
    const credit=fund.order?.creditApplications.reduce((n,application)=>n+cents(application.amountApplied),0n) ?? 0n;
    const acquired=orderId ? -amount+credit : 0n;
    if (orderId) {inventoryPurchases+=acquired;inventoryCashPaid-=amount;}
    if (includeLedger) rows.push({id:`FUND-${fund.id}`,sourceType:orderId ? "ORDER" : "FUNDS",sourceId:orderId ?? fund.id,date:fund.transactionDate.toISOString().slice(0,10),createdAt:fund.createdAt.toISOString(),type:orderId ? "Inventory Purchase" : "Other Cash Movement",description:fund.note ?? fund.type.replaceAll("_"," "),category:orderId ? "Inventory" : fund.type.replaceAll("_"," "),amount:money(amount),paymentMethod:`${fund.source}${fund.location ? " / "+fund.location : ""}`,referenceLabel:fund.order?.orderNumber ?? (orderId ? `Order #${orderId}` : `Funds #${fund.id}`),detail:orderId ? `Acquisition change $${money(acquired)}; supplier credit applied $${money(credit)}; cash movement $${money(amount)}.` : "Existing Funds movement; excluded from profitability totals."});
  }
  // A credit settlement removes acquisition value but moves no cash and is never revenue.
  for (const amendment of creditAmendments) {
    inventoryPurchases-=cents(amendment.settlementAmount);
    if (includeLedger) rows.push({id:`CREDIT-${amendment.id}`,sourceType:"ORDER",sourceId:amendment.orderId,date:amendment.createdAt.toISOString().slice(0,10),createdAt:amendment.createdAt.toISOString(),type:"Inventory Purchase",description:`${amendment.order.orderNumber}: inventory returned to supplier credit`,category:"Inventory",amount:"0.00",paymentMethod:"Supplier credit",referenceLabel:amendment.order.orderNumber,detail:`Acquisition reduced $${amendment.settlementAmount}; cash unchanged. ${amendment.reason}`});
  }
  for (const expense of expenses) {
    expenseTotal+=cents(expense.amount);
    const facts: Expense={id:expense.id,date:expense.date.toISOString().slice(0,10),description:expense.description,category:expense.category,amount:expense.amount.toFixed(2),paidFrom:expense.paidFrom as PaidFrom,version:expense.version,voidedAt:null};
    if (includeLedger) rows.push({id:`EXPENSE-${expense.id}`,sourceType:"BUSINESS_EXPENSE",sourceId:expense.id,date:facts.date,createdAt:expense.createdAt.toISOString(),type:"Operating Expense",description:expense.description,category:expense.category,amount:money(-cents(expense.amount)),paymentMethod:paidFromLabels[facts.paidFrom],referenceLabel:`Expense #${expense.id}`,detail:`Current expense facts, revision ${expense.version}. Original postings and revisions are retained.`,expense:facts});
  }
  return {rows:includeLedger ? selectLedger(rows) : [],from,to,pack:{missingActuals,soldCostWithoutActuals:money(soldCostWithoutActuals),giveawayCost:money(giveawayCost),damageCost:money(damageCost),reconciliationExceptions},summary:{revenue:money(revenue),cogs:money(cogs),grossProfit:money(revenue-cogs),expenses:money(expenseTotal),netOperatingProfit:money(revenue-cogs-expenseTotal),inventoryPurchases:money(inventoryPurchases),inventoryCashPaid:money(inventoryCashPaid),netCashMovement:money(netCashMovement)}};
}
