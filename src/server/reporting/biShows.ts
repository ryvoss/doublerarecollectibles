import type { BusinessData, Visit } from "./businessIntelligenceData";
import { detailLimit } from "./businessIntelligenceData";
import { aggregatePackPerformance } from "./packPerformance";
import { aggregateShowProductPerformance } from "./showProductPerformance";
import { cents, money } from "./accounting";
import { day, dollars, group, iso, ratio, sealedResults, sum } from "./biPeriods";

type Sale = BusinessData["facts"]["sales"][number];
type Pack = BusinessData["facts"]["packSnapshots"][number];
type Entry = BusinessData["facts"]["funds"][number];

export function visitResults(visits: Visit[], lines: Sale["lines"], snapshots: Pack[]) {
  const sealed = sealedResults(lines);
  const pack = aggregatePackPerformance(snapshots).summary;
  const recognized = snapshots.filter(p => p.actualRevenue !== null && p.estimatedCogs !== null);
  const revenue = cents(sealed.revenue) + cents(sum(recognized, p => p.actualRevenue!));
  const cogs = cents(sealed.cogs) + cents(sum(recognized, p => p.estimatedCogs!));
  const profit = revenue - cogs;
  const count = visits.length;
  return {
    finalizedVisits: count, sealed,
    packs: {
      snapshots: snapshots.length, actuals: pack.actualRevenueCount,
      packsSold: pack.packsSold, actualRevenue: pack.actualRevenue, declaredValue: pack.declaredSalesValue,
      recordedSoldCost: snapshots.some(s => s.estimatedCogs === null) ? null : pack.cogs, recognizedCogs: sum(recognized, p => p.estimatedCogs!),
      missingActualIds: snapshots.filter(s => s.actualRevenue === null && (s.packsSold ?? 0) > 0).map(s => s.id),
      missingCostIds: snapshots.filter(s => s.estimatedCogs === null && s.actualRevenue !== null).map(s => s.id),
    },
    recorded: {
      revenue: money(revenue), cogs: money(cogs), grossProfit: money(profit),
      grossMargin: ratio(Number(profit), Number(revenue)),
      averageRevenuePerVisit: ratio(Number(revenue) / 100, count),
      averageGrossProfitPerVisit: ratio(Number(profit) / 100, count),
      attributedExpenses: null, netProfit: null,
    },
  };
}

function singlesAtVisit(visit: Visit, entries: Entry[]) {
  const movement = (location: "CASH" | "DIGITAL") => {
    const posts = entries.filter(f => f.type === "SINGLES_SHOW_GAIN" && f.location === location);
    return posts.length ? sum(posts, f => f.amount) : null;
  };
  const change = (start: Visit["startingCash"], end: Visit["endingCash"]) =>
    end === null ? null : money(cents(end) - cents(start));
  return {
    startingValue: dollars(visit.startingSinglesValue), endingValue: dollars(visit.endingSinglesValue),
    valuationChange: change(visit.startingSinglesValue, visit.endingSinglesValue),
    startingCash: dollars(visit.startingCash), endingCash: dollars(visit.endingCash),
    cashChange: change(visit.startingCash, visit.endingCash), cashReconciliation: movement("CASH"),
    startingDigital: dollars(visit.startingDigital), endingDigital: dollars(visit.endingDigital),
    digitalChange: change(visit.startingDigital, visit.endingDigital), digitalReconciliation: movement("DIGITAL"),
  };
}

export function showAnalysis(data: BusinessData, asOf: string, from: string) {
  const { sales, packSnapshots, funds } = data.facts;
  const byVisit = group(sales, sale => sale.showVisitId);
  const packs = group(packSnapshots, snapshot => snapshot.showVisitId);
  const postings = group(funds, f => f.showVisitId);
  const closed = data.visits.filter(v => v.status === "FINALIZED" && day(v.visitDate) <= asOf);
  const closedIds = new Set(closed.map(v => v.id));
  const catalog = new Map(data.products.map(product => [product.id, product]));
  const linesFor = (visit: Visit) => (byVisit.get(visit.id) ?? []).flatMap(sale => sale.lines);
  const identity = (visit: Visit) => ({
    showId: visit.showId, visitId: visit.id, visitDate: day(visit.visitDate), name: visit.show.name, status: visit.status,
  });

  function productsFor(lines: Sale["lines"]) {
    const aggregated = aggregateShowProductPerformance(lines.map(line => {
      const product = catalog.get(line.productId);
      if (!product) throw new Error("Missing product relation");
      return { ...line, product: { itemId: product.itemId, name: product.name } };
    }));
    return aggregated.products.map(item => ({
      productId: item.productId, units: item.unitsSold, revenue: item.revenue, cogs: item.cogs,
      grossProfit: item.grossProfit, grossMargin: ratio(Number(item.grossProfit), Number(item.revenue)),
      averageRealizedPrice: ratio(Number(item.revenue), item.unitsSold),
    }));
  }
  const detailed = closed.filter(v => day(v.visitDate) >= from);
  const visits = detailed.slice(0, detailLimit).map(visit => {
    const lines = linesFor(visit);
    const recorded = packs.get(visit.id) ?? [];
    return {
      ...identity(visit), startedAt: iso(visit.startedAt), finalizedAt: iso(visit.finalizedAt),
      ...visitResults([visit], lines, recorded), products: productsFor(lines),
      saleIds: (byVisit.get(visit.id) ?? []).map(sale => sale.id),
      singles: singlesAtVisit(visit, postings.get(visit.id) ?? []),
      packResults: recorded.map(p => ({
        snapshotId: p.id, sourceProductId: p.sourceBoxProductId, sold: p.packsSold,
        declaredValue: dollars(p.declaredSalesValue), actualRevenue: dollars(p.actualRevenue),
        cogs: dollars(p.estimatedCogs), cash: dollars(p.actualCashRevenue), digital: dollars(p.actualDigitalRevenue),
      })),
    };
  });
  const recurring = [...group(closed, visit => visit.showId)].map(([showId, occurrences]) => {
    const lines = occurrences.flatMap(linesFor);
    return {
      showId, name: occurrences[0].show.name,
      ...visitResults(occurrences, lines, occurrences.flatMap(v => packs.get(v.id) ?? [])),
      products: productsFor(lines),
    };
  });
  const planned = data.visits.filter(visit => visit.status === "PLANNED" && day(visit.visitDate) >= asOf)
    .sort((a, b) => a.visitDate.getTime() - b.visitDate.getTime() || a.id - b.id);
  const openSales = sales.filter(s => s.showVisitId !== null && !closedIds.has(s.showVisitId));
  return {
    visits, omittedVisits: Math.max(0, detailed.length - visits.length), recurring,
    upcoming: planned.slice(0, 100).map(identity), omittedUpcoming: Math.max(0, planned.length - 100),
    active: data.visits.filter(visit => visit.status === "ACTIVE").map(identity),
    standalone: sealedResults((byVisit.get(null) ?? []).flatMap(sale => sale.lines)),
    linkedOutsideFinalizedScope: sealedResults(openSales.flatMap(sale => sale.lines)),
    availability: { openingQuantities: null, closingQuantities: null, productsOffered: null, eligibleVisits: null,
      confirmedStockouts: null, trueSellThrough: null, demandPerEligibleShow: null },
  };
}
