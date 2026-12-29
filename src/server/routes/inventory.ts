import { developmentErrorDetails, logServerError } from "../security/logging";
import { createReorderPointRouter } from "./reorderPoint";
import { Router } from "express";
import { prisma } from "../prisma";
import {
  allocatedBatchCost,
  inboundBatchQuantity,
  remainingBatchCost,
  remainingBatchQuantity,
  splitRemainingBatchCost,
} from "../services/inventoryCost";

import { isValidPublicMoney } from "../../shared/publicInventory";

const router = Router();

router.patch("/:productId/expected-sale-price", async (req, res) => {
  const productId = Number(req.params.productId);
  const { expectedSalePrice, previousPrice } = req.body ?? {};
  const valid = (value: unknown) => value === null || (typeof value === "number" && isValidPublicMoney(value));
  if (!Number.isSafeInteger(productId) || productId <= 0 || !valid(expectedSalePrice) ||
      !valid(previousPrice) || Object.keys(req.body).length !== 2) {
    return res.status(400).json({ error: "Enter a nonnegative price with up to two decimals or clear it." });
  }
  try {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { publicPrice: true, useExpectedPriceFallback: true, expectedSalePrice: true, type: true },
    });
    if (!product || product.type !== "SEALED") return res.status(404).json({ error: "Product unavailable." });
    const current = product.expectedSalePrice === null ? null : Number(product.expectedSalePrice);
    if (current !== expectedSalePrice) {
      // Pin the legacy display price once. A previously blank listing must also stay blank.
      const pin = product.publicPrice === null && product.useExpectedPriceFallback;
      const result = await prisma.product.updateMany({
        where: { id: productId, type: "SEALED", expectedSalePrice: previousPrice,
          publicPrice: product.publicPrice, useExpectedPriceFallback: product.useExpectedPriceFallback },
        data: { expectedSalePrice, useExpectedPriceFallback: false, ...(pin ? { publicPrice: product.expectedSalePrice } : {}) },
      });
      if (!result.count) return res.status(409).json({ error: "Price changed elsewhere. Refresh and retry." });
    }
    return res.json({ productId, expectedSalePrice });
  } catch (error) {
    logServerError("Expected sale price update failed", error);
    return res.status(500).json({ error: "Could not save expected sale price." });
  }
});

router.use(createReorderPointRouter(async (productId, reorderPoint) => {
  const result = await prisma.product.updateMany({
    where: { id: productId, active: true, sellable: true, type: "SEALED" },
    data: { reorderPoint },
  });
  return result.count > 0;
}));

// ---------------------------------------------------------
// GET INVENTORY SUMMARY
// ---------------------------------------------------------

router.get("/", async (req, res) => {
  try {
    const includeOwned = req.query.scope === "owned";
    const sellingCatalog = { active: true, sellable: true };
    const products = await prisma.product.findMany({
      where: includeOwned ? { OR: [sellingCatalog, { inventoryBatches: { some: {} } }] } : sellingCatalog,
      include: {
        inventoryBatches: {
          include: {
            saleAllocations: true,
            packPoolAllocations: true,
          },
        },
        packPoolsAsSource: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    const inventory = products.map((product) => {
      let unitsPurchased = 0;
      let unitsReceived = 0;
      let unitsInbound = 0;
      let unitsSold = 0;
      let unitsConvertedOut = 0;
      let unitsOnHand = 0;
      let inventoryValue = 0;
      let onHandInventoryValue = 0;
      let inboundInventoryValue = 0;

      for (const batch of product.inventoryBatches) {
        const quantityRemaining = remainingBatchQuantity(batch);

        // Remaining value subtracts both recognized COGS and cost basis
        // transferred into pack inventory.
        const batchRemainingValue = remainingBatchCost(batch);
        const splitCost = splitRemainingBatchCost(batch);

        unitsPurchased += batch.quantityPurchased;
        unitsReceived += batch.quantityReceived;
        unitsInbound += inboundBatchQuantity(batch);
        unitsSold += batch.quantitySold;
        unitsConvertedOut += batch.quantityConverted;
        unitsOnHand += quantityRemaining;
        inventoryValue += batchRemainingValue;
        onHandInventoryValue += splitCost.onHandCost;
        inboundInventoryValue += splitCost.inboundCost;
      }

      const expectedSalePrice =
        product.expectedSalePrice !== null
          ? Number(product.expectedSalePrice)
          : null;

      const retailValue =
        unitsOnHand * (expectedSalePrice ?? 0);

      const potentialGrossProfit =
        retailValue - onHandInventoryValue;

      const potentialGrossMargin =
        retailValue > 0
          ? potentialGrossProfit / retailValue
          : 0;

      return {
        productId: product.id,
        itemId: product.itemId,
        productName: product.name,
        productType: product.type,
        catalogEligible: product.active && product.sellable,
        reorderPoint: product.reorderPoint,
        // Display average of remaining received stock, not a replacement for FIFO batch costs.
        unitCost: unitsOnHand > 0 ? Number((onHandInventoryValue / unitsOnHand).toFixed(2)) : null,

        unitsPurchased,
        unitsReceived,
        unitsInbound,
        unitsSold,
        unitsConvertedOut,
        unitsOnHand,

        inventoryValue: Number(
          inventoryValue.toFixed(2)
        ),
        onHandInventoryValue: Number(onHandInventoryValue.toFixed(2)),
        inboundInventoryValue: Number(inboundInventoryValue.toFixed(2)),

        expectedSalePrice: includeOwned ? expectedSalePrice : expectedSalePrice ?? 0,

        retailValue: Number(
          retailValue.toFixed(2)
        ),

        potentialGrossProfit: Number(
          potentialGrossProfit.toFixed(2)
        ),

        potentialGrossMargin: Number(
          potentialGrossMargin.toFixed(4)
        ),

        batchCount: product.inventoryBatches.length,
        packPoolCount: product.packPoolsAsSource.length,
        unitType: product.unitType,
        packsPerBox: product.packsPerBox,
        packDisplayName: product.packDisplayName,
        defaultPackPrice: product.defaultPackPrice === null ? null : Number(product.defaultPackPrice),
      };
    });

    // Keep catalog rows and any off-catalog batches that still carry units or basis.
    res.json(includeOwned ? inventory.filter(item =>
      item.catalogEligible || item.unitsOnHand !== 0 || item.unitsInbound !== 0 || item.inventoryValue !== 0
    ) : inventory);
  } catch (error) {
    logServerError("Error retrieving inventory:", error);

    res.status(500).json({
      error: "Failed to retrieve inventory",
      ...developmentErrorDetails(error),
    });
  }
});

// ---------------------------------------------------------
// GET INVENTORY DETAIL FOR ONE PRODUCT
// ---------------------------------------------------------

router.get("/:productId", async (req, res) => {
  try {
    const productId = Number(req.params.productId);

    if (!Number.isInteger(productId)) {
      return res.status(400).json({
        error: "productId must be a valid integer",
      });
    }

    const product = await prisma.product.findUnique({
      where: {
        id: productId,
      },
      include: {
        inventoryBatches: {
          include: {
            saleAllocations: true,
            packPoolAllocations: true,

            orderLine: {
              include: {
                order: {
                  include: {
                    corrections: {
                      include: { changes: { orderBy: { id: "asc" } } },
                      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                    },
                  },
                },
              },
            },
          },
        },
        packPoolsAsSource: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });

    if (!product) {
      return res.status(404).json({
        error: "Product not found",
      });
    }

    // Sort by the actual purchase date rather than the date the
    // inventory batch happened to be entered into the system.
    //
    // If two batches have the same order date, batch ID is used
    // as the tie-breaker.
    product.inventoryBatches.sort((a, b) => {
      const dateDifference =
        a.orderLine.order.orderDate.getTime() -
        b.orderLine.order.orderDate.getTime();

      if (dateDifference !== 0) {
        return dateDifference;
      }

      return a.id - b.id;
    });

    let unitsPurchased = 0;
    let unitsReceived = 0;
    let unitsInbound = 0;
    let unitsSold = 0;
    let unitsConvertedOut = 0;
    let unitsOnHand = 0;
    let inventoryValue = 0;
    let onHandInventoryValue = 0;
    let inboundInventoryValue = 0;

    const batches = product.inventoryBatches.map((batch) => {
      const quantityRemaining = remainingBatchQuantity(batch);

      // Cost removed through either a sale or a Box-to-Pack transfer.
      const allocatedCost = allocatedBatchCost(batch);

      // Exact historical cost still remaining in inventory.
      const remainingValue = remainingBatchCost(batch);
      const splitCost = splitRemainingBatchCost(batch);

      unitsPurchased += batch.quantityPurchased;
      unitsReceived += batch.quantityReceived;
      unitsInbound += inboundBatchQuantity(batch);
      unitsSold += batch.quantitySold;
      unitsConvertedOut += batch.quantityConverted;
      unitsOnHand += quantityRemaining;
      inventoryValue += remainingValue;
      onHandInventoryValue += splitCost.onHandCost;
      inboundInventoryValue += splitCost.inboundCost;

      return {
        batchId: batch.id,

        orderId: batch.orderLine.order.id,
        orderNumber: batch.orderLine.order.orderNumber,
        orderDate: batch.orderLine.order.orderDate,

        quantityPurchased: batch.quantityPurchased,
        quantityReceived: batch.quantityReceived,
        quantityInbound: inboundBatchQuantity(batch),
        quantitySold: batch.quantitySold,
        quantityConverted: batch.quantityConverted,
        quantityRemaining,

        landedCost: Number(batch.landedCost),
        landedUnitCost: Number(batch.landedUnitCost),

        allocatedCost: Number(
          allocatedCost.toFixed(2)
        ),

        remainingValue: Number(
          remainingValue.toFixed(2)
        ),
        onHandValue: Number(splitCost.onHandCost.toFixed(2)),
        inboundValue: Number(splitCost.inboundCost.toFixed(2)),

        correctionCount: batch.orderLine.order.corrections.length,
        corrections: batch.orderLine.order.corrections.map(correction => ({
          id: correction.id,
          reason: correction.reason,
          notes: correction.notes,
          createdAt: correction.createdAt,
          oldOrderTotal: Number(correction.oldOrderTotal),
          newOrderTotal: Number(correction.newOrderTotal),
          changes: correction.changes
            .filter(change => change.orderLineId === null || change.orderLineId === batch.orderLineId)
            .map(change => ({
              id: change.id,
              field: change.field,
              oldValue: Number(change.oldValue),
              newValue: Number(change.newValue),
            })),
        })),

        createdAt: batch.createdAt,
      };
    });

    const packPools = product.packPoolsAsSource.map(pool => ({
        packPoolId: pool.id,
        packDisplayName: pool.packDisplayName,
        boxesConsumed: pool.boxesConsumed,
        packsCreated: pool.packsCreated,
        packsRemaining: pool.packsRemaining,
        totalCostBasis: Number(pool.totalCostBasis),
        remainingCostBasis: Number(pool.remainingCostBasis),
        costPerPack: Number(pool.costPerPack),
        createdAt: pool.createdAt,
      }));

    const expectedSalePrice =
      product.expectedSalePrice !== null
        ? Number(product.expectedSalePrice)
        : 0;

    const retailValue =
      unitsOnHand * expectedSalePrice;

    const potentialGrossProfit =
        retailValue - onHandInventoryValue;

    const potentialGrossMargin =
      retailValue > 0
        ? potentialGrossProfit / retailValue
        : 0;

    res.json({
      product: {
        id: product.id,
        itemId: product.itemId,
        name: product.name,
        type: product.type,
        expectedSalePrice,
      },

      summary: {
        unitsPurchased,
        unitsReceived,
        unitsInbound,
        unitsSold,
        unitsConvertedOut,
        unitsOnHand,

        inventoryValue: Number(
          inventoryValue.toFixed(2)
        ),
        onHandInventoryValue: Number(onHandInventoryValue.toFixed(2)),
        inboundInventoryValue: Number(inboundInventoryValue.toFixed(2)),

        retailValue: Number(
          retailValue.toFixed(2)
        ),

        potentialGrossProfit: Number(
          potentialGrossProfit.toFixed(2)
        ),

        potentialGrossMargin: Number(
          potentialGrossMargin.toFixed(4)
        ),

        batchCount: batches.length,
        packPoolCount: packPools.length,
      },

      batches,
      packPools,
    });
  } catch (error) {
    logServerError(
      "Error retrieving inventory detail:",
      error
    );

    res.status(500).json({
      error: "Failed to retrieve inventory detail",
      ...developmentErrorDetails(error),
    });
  }
});

export default router;
