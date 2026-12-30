import type { BusinessData } from "./businessIntelligenceData";
import { accountingFromFacts, cents, money, type AccountingFacts } from "./accounting";
import { aggregatePackPerformance } from "./packPerformance";
import { expenseCategories } from "../../shared/accounting";

export const day = (date: Date) => date.toISOString().slice(0, 10);
export const iso = (date: Date | null) => date?.toISOString() ?? null;
const dayMs = 86_400_000;
export const difference = (end: string, start: string) => (Date.parse(end) - Date.parse(start)) / dayMs;
export function shift(date: string, days: number) {
  return day(new Date(Date.parse(date) + days * dayMs));
}
export function planningPeriods(asOf: string) {
  const date = new Date(asOf);
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  // Clamp the prior anniversary for leap days, then use the following inclusive day.
  if (date.getUTCMonth() !== new Date(asOf).getUTCMonth()) date.setUTCDate(0);
  const detailFrom = shift(day(date), 1);
  const windows = [
    { key: "last30", from: shift(asOf, -29) },
    { key: "last60", from: shift(asOf, -59) },
    { key: "last90", from: shift(asOf, -89) },
    { key: "yearToDate", from: asOf.slice(0, 4) + "-01-01" },
    { key: "lifetime", from: null },
  ] as const;
  return { detailFrom, windows };
}

export type PeriodKey = ReturnType<typeof planningPeriods>["windows"][number]["key"];
export const ratio = (value: number, base: number) => base > 0 ? value / base : null;
type Amount = Parameters<typeof cents>[0];
export const dollars = (value: Amount | null) => value == null ? null : money(cents(value));
export function sum<T>(rows: T[], read: (row: T) => Amount) {
  return money(rows.reduce((total, row) => total + cents(read(row)), 0n));
}

export function group<T, K>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const id = key(row);
    const existing = map.get(id);
    if (existing) existing.push(row);
    else map.set(id, [row]);
  }
  return map;
}

type SaleLine = AccountingFacts["sales"][number]["lines"][number];
export function sealedResults(lines: SaleLine[]) {
  const unitsSold = lines.reduce((n, line) => n + line.quantity, 0);
  const revenue = sum(lines, line => line.revenue);
  const cogs = sum(lines, line => line.cogs);
  const grossProfit = sum(lines, line => line.grossProfit);
  const allocatedCogs = sum(lines.flatMap(line => line.allocations), allocation => allocation.totalCost);
  return {
    unitsSold, revenue, cogs, grossProfit, allocatedCogs,
    reconciles: allocatedCogs === cogs && cents(revenue) - cents(cogs) === cents(grossProfit),
    grossMargin: ratio(Number(grossProfit), Number(revenue)),
    averageSalePrice: ratio(Number(revenue), unitsSold),
    grossProfitPerDollarSoldCost: ratio(Number(grossProfit), Number(cogs)),
  };
}

type Posting = AccountingFacts["funds"][number];
export function movements(funds: Posting[]) {
  return [...group(funds, entry => entry.type).entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([type, rows]) => ({
      type, net: sum(rows, row => row.amount),
      sealed: sum(rows.filter(row => row.source === "SEALED"), row => row.amount),
      singles: sum(rows.filter(row => row.source === "SINGLES"), row => row.amount),
    }));
}

function emptyFacts(): AccountingFacts {
  return { sales: [], funds: [], expenses: [], creditAmendments: [], packSnapshots: [] };
}

export function timeSeries(data: BusinessData, asOf: string, detailFrom: string) {
  const { windows } = planningPeriods(asOf);
  const byVisit = group(data.facts.sales, sale => sale.showVisitId);
  function bucket(from: string | null, to: string) {
    return { from, to, facts: emptyFacts(), visits: [] as BusinessData["visits"], visitSales: [] as AccountingFacts["sales"] };
  }
  const standard = windows.map(({ key, from }) => ({ key, ...bucket(from, asOf) }));
  const weekly = new Map<string, ReturnType<typeof bucket>>();
  const monthly = new Map<string, ReturnType<typeof bucket>>();
  for (let date = detailFrom; date <= asOf; date = shift(date, 1)) {
    const monday = shift(date, -((new Date(date).getUTCDay() + 6) % 7));
    for (const [map, key] of [[weekly, monday], [monthly, date.slice(0, 7)]] as const) {
      const current = map.get(key);
      if (current) current.to = date;
      else map.set(key, bucket(date, date));
    }
  }
  // Route each fact once by the same effective day used by Accounting.
  function assign(date: string, add: (row: ReturnType<typeof bucket>) => void) {
    if (date > asOf) return;
    for (const row of standard) if (!row.from || date >= row.from) add(row);
    if (date < detailFrom) return;
    add(weekly.get(shift(date, -((new Date(date).getUTCDay() + 6) % 7)))!);
    add(monthly.get(date.slice(0, 7))!);
  }
  for (const sale of data.facts.sales) assign(day(sale.saleDate), row => row.facts.sales.push(sale));
  for (const entry of data.facts.funds) assign(day(entry.transactionDate), row => row.facts.funds.push(entry));
  for (const expense of data.facts.expenses) assign(day(expense.date), row => row.facts.expenses.push(expense));
  for (const credit of data.facts.creditAmendments) assign(day(credit.createdAt), row => row.facts.creditAmendments.push(credit));
  for (const pack of data.facts.packSnapshots) assign(day(pack.showVisit.visitDate), row => row.facts.packSnapshots.push(pack));
  for (const visit of data.visits) {
    if (visit.status === "FINALIZED") assign(day(visit.visitDate), row => {
      row.visits.push(visit);
      for (const sale of byVisit.get(visit.id) ?? []) row.visitSales.push(sale);
    });
  }
  return { standard, weekly: [...weekly.values()], monthly: [...monthly.values()] };
}

export function periodPerformance(row: ReturnType<typeof timeSeries>["standard"][number] | ReturnType<typeof timeSeries>["weekly"][number]) {
  const { facts, from, to } = row;
  const { summary, pack } = accountingFromFacts(facts, from ?? "", to, false);
  const sealed = sealedResults(facts.sales.flatMap(sale => sale.lines));
  const summaryPack = aggregatePackPerformance(facts.packSnapshots).summary;
  const recognized = facts.packSnapshots.filter(p => p.actualRevenue !== null && p.estimatedCogs !== null);
  const coverage = facts.sales.length + facts.expenses.length + facts.funds.length +
    facts.creditAmendments.length + facts.packSnapshots.length;
  const categories = group(facts.expenses, expense =>
    expenseCategories.some(category => category === expense.category) ? expense.category : "Unclassified");
  const linked = sealedResults(row.visitSales.flatMap(sale => sale.lines));
  const showRevenue = cents(linked.revenue) + cents(sum(recognized, p => p.actualRevenue!));
  const showProfit = cents(linked.grossProfit) + cents(sum(recognized, p => p.actualRevenue!)) - cents(sum(recognized, p => p.estimatedCogs!));
  return {
    from, to, sealed, recordedFinancialFacts: coverage,
    coverage: coverage ? "recorded" : "insufficient_data",
    averageRecordedRevenuePerFinalizedVisit: ratio(Number(showRevenue) / 100, row.visits.length),
    averageRecordedGrossProfitPerFinalizedVisit: ratio(Number(showProfit) / 100, row.visits.length),
    accounting: { ...summary, grossMargin: ratio(Number(summary.grossProfit), Number(summary.revenue)) },
    packs: {
      recognizedGrossProfit: money(cents(sum(recognized, p => p.actualRevenue!)) - cents(sum(recognized, p => p.estimatedCogs!))),
      actualCash: summaryPack.cashRevenue, actualDigital: summaryPack.digitalRevenue,
      snapshotCount: summaryPack.snapshotCount, packsSold: summaryPack.packsSold,
      declaredValue: summaryPack.declaredSalesValue, actualRevenue: summaryPack.actualRevenue,
      actualCount: summaryPack.actualRevenueCount, missingActualIds: pack.missingActuals.map(item => item.snapshotId),
      recognizedRevenue: sum(recognized, p => p.actualRevenue!),
      recognizedCogs: sum(recognized, p => p.estimatedCogs!),
      unmatchedSoldCost: pack.soldCostWithoutActuals, giveawayCost: pack.giveawayCost, damageCost: pack.damageCost,
      exceptionIds: pack.reconciliationExceptions.map(issue => issue.id),
      complete: !pack.missingActuals.length && !pack.reconciliationExceptions.length &&
        !facts.packSnapshots.some(p => (p.packsSold ?? 0) > 0 && p.estimatedCogs === null),
    },
    expensesByCategory: [...categories].map(([category, records]) => ({ category, amount: sum(records, r => r.amount) })),
    fundMovements: movements(facts.funds),
    supplierCreditApplied: sum(facts.funds.flatMap(f => f.order?.creditApplications ?? []), a => a.amountApplied),
    creditsIssued: sum(facts.creditAmendments, a => a.settlementAmount),
    finalizedVisits: row.visits.length,
    matchedOperatingResult: {
      excludesSingles: true,
      packRevenueCoverage: summaryPack.snapshotCount ? ratio(summaryPack.actualRevenueCount, summaryPack.snapshotCount) : null,
    },
    purchases: {
      grossCashOut: sum(facts.funds.filter(f => f.type === "ORDER_PURCHASE"), f => money(-cents(f.amount))),
      corrections: sum(facts.funds.filter(f => f.type === "ORDER_CORRECTION"), f => f.amount),
      refunds: sum(facts.funds.filter(f => f.type === "ORDER_REFUND"), f => f.amount),
    },
  };
}
