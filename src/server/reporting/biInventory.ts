import type { BusinessData, Product } from "./businessIntelligenceData";
import { detailLimit } from "./businessIntelligenceData";
import { day, difference, dollars, group, iso, ratio, sealedResults, sum, type timeSeries } from "./biPeriods";
import { cents, money } from "./accounting";
import { remainingBatchQuantity, inboundBatchQuantity, splitRemainingBatchCost } from "../services/inventoryCost";
import { calculateSealedInventoryPosition } from "../services/businessPosition";
import { estimates, inventoryTotals, needsReorder, physicalStock, stockStatus } from "../../shared/inventoryOperations";

const display = (amount: number | null) => amount === null ? null : amount.toFixed(2);
const average = (total: number, units: number) => units > 0 ? (total / units).toFixed(6) : null;

function stockFor(product: Product, asOf: string, references: Map<number, { orderId: number; orderDate: Date }>) {
  const events = product.inventoryBatches.flatMap(batch => batch.receiptEvents);
  const first = events.filter(event => event.type === "RECEIVED" && event.quantityDelta > 0)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())[0];
  const batches = product.inventoryBatches.map(batch => {
    const ref = references.get(batch.orderLineId);
    if (!ref) throw new Error("Missing inventory order reference");
    const split = splitRemainingBatchCost(batch);
    const onHand = remainingBatchQuantity(batch);
    const inbound = inboundBatchQuantity(batch);
    const received = batch.receiptEvents.reduce((n, event) => n + event.quantityDelta, 0);
    const complete = received === batch.quantityReceived && (batch.quantityReceived === 0 ||
      batch.receiptEvents.some(event => event.type === "RECEIVED" && event.quantityDelta > 0));
    const firstReceipt = batch.receiptEvents.find(event => event.type === "RECEIVED" && event.quantityDelta > 0);
    return {
      batchId: batch.id, lineId: batch.orderLineId, orderId: ref.orderId, orderDate: day(ref.orderDate),
      orderAgeDays: day(ref.orderDate) <= asOf ? difference(asOf, day(ref.orderDate)) : null, purchased: batch.quantityPurchased,
      received: batch.quantityReceived, sold: batch.quantitySold, converted: batch.quantityConverted,
      onHand, inbound, landedUnitCost: batch.landedUnitCost.toFixed(6), landedCost: dollars(batch.landedCost),
      onHandCost: display(split.onHandCost), inboundCost: display(split.inboundCost),
      remainingBasis: display(split.onHandCost + split.inboundCost),
      firstRecordedReceipt: iso(firstReceipt?.occurredAt ?? null), receiptEventsReconcile: complete,
      physicalAgeDays: null,
    };
  });
  const unitsOnHand = batches.reduce((n, b) => n + b.onHand, 0);
  const unitsInbound = batches.reduce((n, b) => n + b.inbound, 0);
  const onHandInventoryValue = Number(sum(batches, b => b.onHandCost!));
  const inboundCost = Number(sum(batches, b => b.inboundCost!));
  const expectedSalePrice = product.expectedSalePrice === null ? null : Number(product.expectedSalePrice);
  const row = {
    productId: product.id, itemId: product.itemId, productName: product.name, reorderPoint: product.reorderPoint,
    unitsOnHand, unitsInbound, onHandInventoryValue, inventoryValue: Number(sum(batches, b => b.remainingBasis!)),
    expectedSalePrice,
  };
  const unit = estimates(row);
  return {
    row, batches, firstRecordedReceipt: iso(first?.occurredAt ?? null),
    stock: {
      onHand: unitsOnHand, inbound: unitsInbound, owned: unitsOnHand + unitsInbound,
      onHandCost: display(onHandInventoryValue), inboundCost: display(inboundCost), ownedCost: display(row.inventoryValue),
      averageOnHandCost: average(onHandInventoryValue, unitsOnHand), averageInboundCost: average(inboundCost, unitsInbound),
      physicalStatus: physicalStock(row), reorderStatus: stockStatus(row),
      needsReorder: product.active && product.sellable ? needsReorder(row) : null,
    },
    expectations: {
      savedPrice: dollars(product.expectedSalePrice), missingPrice: expectedSalePrice === null,
      grossProfitPerUnit: unit.profit, grossMargin: unit.margin === null ? null : unit.margin / 100,
      onHand: project([row], "onHand"), complete: project([row], "complete"),
    },
  };
}

function project(rows: Parameters<typeof inventoryTotals>[0], scope: Parameters<typeof inventoryTotals>[1]) {
  const result = inventoryTotals(rows, scope);
  const cost = display(result.cost);
  const revenue = display(result.revenue);
  const grossProfit = display(result.profit);
  return { cost, revenue, grossProfit, grossMargin: ratio(Number(grossProfit), Number(revenue)), unpricedProducts: result.missing };
}

export function inventoryAnalysis(data: BusinessData, windows: ReturnType<typeof timeSeries>["standard"], asOf: string, from: string) {
  const references = new Map(data.orders.flatMap(order => order.lines.map(line =>
    [line.id, { orderId: order.id, orderDate: order.orderDate }] as const)));
  const sales = windows.map(window => ({ period: window.key, byProduct: group(
    window.facts.sales.flatMap(sale => sale.lines), line => line.productId) }));
  const lastSale = new Map<number, string>();
  for (const sale of data.facts.sales) {
    const date = day(sale.saleDate);
    for (const line of sale.lines) if (date > (lastSale.get(line.productId) ?? "")) lastSale.set(line.productId, date);
  }
  const sealed = data.products.filter(product => product.type === "SEALED");
  const batchIssues: number[] = [];
  const products = sealed.map(product => {
    const { row, stock, batches, firstRecordedReceipt, expectations } = stockFor(product, asOf, references);
    for (const batch of batches) if (batch.onHand < 0 || batch.inbound < 0 || Number(batch.remainingBasis) < 0) batchIssues.push(batch.batchId);
    const receipts = product.inventoryBatches.flatMap(batch => batch.receiptEvents);
    const inbound = batches.filter(batch => batch.inbound > 0);
    const incompleteEvents = batches.some(batch => !batch.receiptEventsReconcile);
    const history = sales.map(({ period, byProduct }, index) => {
      const start = windows[index].from;
      return {
        period, ...sealedResults(byProduct.get(product.id) ?? []),
        purchasedUnits: batches.reduce((n, batch) => n + (batch.orderDate <= asOf && (!start || batch.orderDate >= start) ? batch.purchased : 0), 0),
        receiptCoverage: incompleteEvents ? "partial" : "recorded",
        receivedUnits: incompleteEvents ? null : receipts.reduce((n, event) => n + (
          (!start || day(event.occurredAt) >= start) && day(event.occurredAt) <= asOf ? event.quantityDelta : 0), 0),
        recordedReceiptUnits: receipts.reduce((n, event) => n + (event.type === "RECEIVED" && (!start || day(event.occurredAt) >= start)
          && day(event.occurredAt) <= asOf ? event.quantityDelta : 0), 0),
      };
    });
    const pools = product.packPoolsAsSource;
    return {
      row, exported: {
        productId: product.id, sku: product.itemId, name: product.name, type: product.type, unitType: product.unitType,
        active: product.active, sellable: product.sellable, parentId: product.parentProductId,
        unitsPerParent: product.quantityPerParent, reorderPoint: product.reorderPoint,
        stock, expectations, history, firstRecordedReceipt, lastSaleDate: lastSale.get(product.id) ?? null,
        caseRelationship: product.parentProductId === null ? null : { parentProductId: product.parentProductId, childUnits: product.quantityPerParent },
        remainingBatches: batches.filter(batch => batch.onHand || batch.inbound || Number(batch.remainingBasis)),
        incompleteReceiptBatchIds: batches.filter(batch => !batch.receiptEventsReconcile).map(batch => batch.batchId),
        inboundOrderIds: [...new Set(inbound.map(batch => batch.orderId))],
        packs: { units: pools.reduce((n, pool) => n + pool.packsRemaining, 0),
          remainingBasis: sum(pools, pool => pool.remainingCostBasis), defaultPrice: dollars(product.defaultPackPrice) },
      },
    };
  });
  const rows = products.map(p => p.row);
  const position = calculateSealedInventoryPosition(data.products);
  const inventory = {
    catalogCount: sealed.length, activeCount: sealed.filter(p => p.active).length,
    ownedCount: rows.filter(row => row.unitsOnHand + row.unitsInbound > 0).length,
    inStockCount: rows.filter(row => row.unitsOnHand > 0).length,
    missingExpectedPriceProductIds: rows.filter(row => row.unitsOnHand + row.unitsInbound > 0 && row.expectedSalePrice === null).map(row => row.productId),
    onHandUnits: rows.reduce((n, row) => n + row.unitsOnHand, 0),
    inboundUnits: rows.reduce((n, row) => n + row.unitsInbound, 0),
    ownedUnits: rows.reduce((n, row) => n + row.unitsOnHand + row.unitsInbound, 0),
    onHand: project(rows, "onHand"), complete: project(rows, "complete"),
    businessPositionIncludingPacks: {
      onHandCost: display(position.sealedInventoryOnHandCost), inboundCost: display(position.sealedInventoryInboundCost),
      ownedCost: display(position.sealedInventoryCost), expectedRetail: display(position.sealedExpectedRetail),
      unpricedUnits: position.missingExpectedPriceUnits,
    },
    packs: { remainingBasis: sum(sealed.flatMap(p => p.packPoolsAsSource), pool => pool.remainingCostBasis),
      packsRemaining: sealed.flatMap(p => p.packPoolsAsSource).reduce((n, pool) => n + pool.packsRemaining, 0) },
  };
  const orderPayments = group(data.facts.funds.filter(f => f.orderId !== null), f => f.orderId);
  const batchByLine = new Map(data.products.flatMap(product => product.inventoryBatches.map(batch => [batch.orderLineId, batch] as const)));
  const parentUnits = new Map(data.products.map(product => [product.id, product.unitType]));
  const orders = data.orders.map(order => {
    const posting = orderPayments.get(order.id);
    return {
      receivingState: order.status === "DRAFT" ? null : order.lines.every(line => {
        const batch = batchByLine.get(line.id);
        return batch && batch.quantityReceived === batch.quantityPurchased;
      }) ? "received" : order.lines.some(line => (batchByLine.get(line.id)?.quantityReceived ?? 0) > 0) ? "partial" : "pending",
      orderId: order.id, orderNumber: order.orderNumber, orderDate: day(order.orderDate), status: order.status,
      finalizedAt: iso(order.finalizedAt), inTransitAt: iso(order.inTransitAt),
      shipping: dollars(order.shippingCost), tariffs: dollars(order.tariffCost), other: dollars(order.otherCost),
      adjustment: dollars(order.adjustment), productCost: sum(order.lines, line => line.productCost),
      landedCost: order.lines.every(line => line.landedCost !== null) && order.status === "FINALIZED"
        ? sum(order.lines, line => line.landedCost!) : null,
      cashPaidAtFinalization: posting ? money(-cents(posting[0].amount)) : null,
      creditApplied: sum(order.creditApplications, application => application.amountApplied),
      credits: order.creditApplications.map(a => ({ creditId: a.supplierCreditId, applied: dollars(a.amountApplied), at: iso(a.createdAt) })),
      settlements: order.amendments.map(a => ({ id: a.id, at: iso(a.createdAt), type: a.settlementType, amount: dollars(a.settlementAmount) })),
      lines: order.lines.map(line => ({
        purchasedUnitType: parentUnits.get(line.purchasedProductId) ?? null,
        batchId: batchByLine.get(line.id)?.id ?? null,
        receivedUnits: batchByLine.get(line.id)?.quantityReceived ?? null,
        inboundUnits: batchByLine.has(line.id) ? inboundBatchQuantity(batchByLine.get(line.id)!) : null,
        lineId: line.id, purchasedProductId: line.purchasedProductId, productId: line.sellableProductId,
        purchased: line.quantityPurchased, sellableUnits: line.sellableQuantity, productCost: dollars(line.productCost),
        landedCost: dollars(line.landedCost), landedUnitCost: line.landedUnitCost?.toFixed(6) ?? null,
      })),
    };
  });
  const byLine = new Map(orders.flatMap(order => order.lines.map(line => [line.lineId, order] as const)));
  const receipts = sealed.flatMap(product => product.inventoryBatches.flatMap(batch => {
    const order = byLine.get(batch.orderLineId)!;
    return batch.receiptEvents.map(event => ({
      eventId: event.id, batchId: batch.id, orderId: order.orderId, lineId: batch.orderLineId,
      productId: product.id, type: event.type, delta: event.quantityDelta, occurredAt: event.occurredAt.toISOString(),
      orderToReceiptDays: event.type === "RECEIVED" && event.quantityDelta > 0 && day(event.occurredAt) >= order.orderDate
        ? difference(day(event.occurredAt), order.orderDate) : null,
    }));
  })).filter(event => event.occurredAt.slice(0, 10) >= from && event.occurredAt.slice(0, 10) <= asOf)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.eventId - a.eventId);
  const inboundOrders = new Set(products.flatMap(p => p.exported.inboundOrderIds));
  const finalizedOrders = orders.filter(order => order.status === "FINALIZED");
  const detail = finalizedOrders.filter(order => order.orderDate >= from && order.orderDate <= asOf);
  const requiredIds = new Set([...inboundOrders, ...receipts.slice(0, detailLimit).map(event => event.orderId),
    ...products.flatMap(product => product.exported.remainingBatches.map(batch => batch.orderId))]);
  const included = new Set(detail.slice(0, detailLimit).map(order => order.orderId));
  return {
    inventory, products: products.map(p => p.exported), batchIssues,
    purchasing: {
      orderIndex: orders.map(order => ({ orderId: order.orderId, orderDate: order.orderDate, status: order.status,
        receivingState: order.receivingState, landedCost: order.landedCost, productCost: order.productCost,
        creditApplied: order.creditApplied, cashPaidAtFinalization: order.cashPaidAtFinalization })),
      drafts: orders.filter(order => order.status === "DRAFT"),
      linkedOlderOrders: finalizedOrders.filter(order => !included.has(order.orderId) && requiredIds.has(order.orderId)),
      partialOrderIds: finalizedOrders.filter(order => order.receivingState === "partial").map(order => order.orderId),
      lifetimeLandedCost: finalizedOrders.some(order => order.landedCost === null) ? null : sum(finalizedOrders, order => order.landedCost!),
      lifetimeProductCost: sum(finalizedOrders, order => order.productCost),
      finalized: detail.slice(0, detailLimit), omittedOrders: Math.max(0, detail.length - detailLimit),
      inboundOrderIds: [...inboundOrders], receipts: receipts.slice(0, detailLimit), omittedReceipts: Math.max(0, receipts.length - detailLimit),
      lifetimeFinalizedOrders: orders.filter(order => order.status === "FINALIZED").length,
      credits: data.credits.map(credit => ({ creditId: credit.id, orderId: credit.sourceOrderId,
        original: dollars(credit.originalAmount), remaining: dollars(credit.remainingAmount), createdAt: iso(credit.createdAt) })),
    },
  };
}
