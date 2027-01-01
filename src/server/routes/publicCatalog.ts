import { createHash } from "node:crypto";
import { Router } from "express";
import type { RequestHandler } from "express";
import { publicApiLimiter, publicImageLimiter } from "../security/httpSecurity";
import sharp from "sharp";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import type { CatalogProduct, PublicCatalog } from "../../shared/publicCatalog";
import { effectivePublicPrice, listingEligibility, publicAvailabilityForUnits } from "../../shared/publicInventory";
import { inboundBatchQuantity, remainingBatchQuantity } from "../services/inventoryCost";
import { MAX_PRODUCT_IMAGE_BYTES } from "../services/productImageStorage";
import type { ProductImageStorage } from "../services/productImageStorage";

const select = {
  id: true, active: true, sellable: true, unitType: true, publicVisible: true,
  publicSlug: true, displayName: true, shortDescription: true, publicType: true, publicLanguage: true,
  publicPrice: true, expectedSalePrice: true, useExpectedPriceFallback: true,
  showWhenSoldOut: true, featured: true, imageKey: true, publicImageApproved: true,
  inventoryBatches: { select: {
    quantityReceived: true, quantitySold: true, quantityConverted: true, quantityPurchased: true,
  } },
} satisfies Prisma.ProductSelect;

export type CatalogSource = Prisma.ProductGetPayload<{ select: typeof select }>;

const slugPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;
const revisionPattern = /^[a-f0-9]{64}\.webp$/;

function approvedUrl(item: CatalogSource) {
  if (!item.publicImageApproved || !item.imageKey || !Number.isSafeInteger(item.id) || item.id < 1) return null;
  const prefix = "products/" + item.id + "/";
  if (!item.imageKey.startsWith(prefix) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(jpg|png|webp)$/.test(item.imageKey.slice(prefix.length))) return null;
  const revision = createHash("sha256").update(item.imageKey).digest("hex");
  return "/api/public/catalog-images/" + item.publicSlug + "/" + revision + ".webp";
}

function customerLabel(value: string) {
  return value.trim().replace(/\s+/g, " ").replace(/\b\w+/g, word =>
    word[0]!.toUpperCase() + word.slice(1).toLowerCase());
}

export function catalogProduct(item: CatalogSource): CatalogProduct | null {
  if (!item.publicSlug || !slugPattern.test(item.publicSlug) || item.unitType === "CASE") return null;
  let onHand = 0;
  let inbound = 0;
  for (const batch of item.inventoryBatches) {
    onHand += remainingBatchQuantity(batch);
    inbound += inboundBatchQuantity(batch);
  }
  const stockStatus = publicAvailabilityForUnits(onHand, inbound);
  const state = {
    ...item, stockStatus,
    publicPrice: item.publicPrice === null ? null : Number(item.publicPrice),
    expectedSalePrice: item.expectedSalePrice === null ? null : Number(item.expectedSalePrice),
  };
  const { eligible, featured } = listingEligibility(state);
  const price = effectivePublicPrice(state);
  if (!eligible || price === null || !item.displayName || !item.publicType || !item.publicLanguage) return null;

  // Keep this construction explicit. No Prisma object or business field crosses the boundary.
  const type = customerLabel(item.publicType).replace(/ (Box|Pack|Bundle)$/, word => word.toLowerCase());
  return {
    slug: item.publicSlug,
    name: item.displayName.trim(),
    type,
    language: customerLabel(item.publicLanguage),
    priceCents: Math.round(price * 100),
    availability: stockStatus === "IN_STOCK" ? "In stock" : stockStatus === "LOW_STOCK" ? "Low stock" : "Sold out",
    ...(item.shortDescription?.trim() ? { description: item.shortDescription.trim() } : {}),
    imageUrl: approvedUrl(item),
    featured,
  };
}

export function catalogReader(db: PrismaClient) {
  // Keep the product and batch reads in one snapshot during receipts and conversions.
  return (slug?: string) => db.$transaction(tx => tx.product.findMany({
    where: {
      active: true, sellable: true, publicVisible: true, unitType: { not: "CASE" },
      publicSlug: slug ?? { not: null },
    },
    select,
    orderBy: { publicSlug: "asc" },
  }), { isolationLevel: "RepeatableRead" });
}

export function createPublicCatalogRouter(
  read: (slug?: string) => Promise<CatalogSource[]>,
  storage: Pick<ProductImageStorage, "readProductImage">,
  limits: { catalog: RequestHandler; image: RequestHandler } = { catalog: publicApiLimiter, image: publicImageLimiter },
) {
  const router = Router({ strict: true, caseSensitive: true });
  router.use((req, res, next) => {
    if (!/^\/catalog(?:-images)?(?:\/|$)/.test(req.path)) return next("router");
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
    next();
  });
  router.use("/catalog", limits.catalog);
  router.use("/catalog-images", limits.image);
  router.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.set("Allow", "GET, HEAD").status(405).end();
      return;
    }
    if (req.path.includes("%")) return res.status(404).end();
    next();
  });

  router.get("/catalog", async (_req, res) => {
    try {
      const products = (await read()).map(catalogProduct).filter(product => product !== null);
      const body: PublicCatalog = { products };
      res.json(body);
    } catch {
      res.status(503).json({ error: "Catalog unavailable" });
    }
  });

  async function lookup(slug: string) {
    if (!slugPattern.test(slug)) return null;
    const [item] = await read(slug);
    if (!item || item.publicSlug !== slug) return null;
    const product = catalogProduct(item);
    return product ? { product, key: item.imageKey } : null;
  }

  router.get("/catalog/:slug", async (req, res) => {
    try {
      const match = await lookup(req.params.slug);
      if (!match) return res.status(404).end();
      return res.json(match.product);
    } catch {
      return res.status(503).json({ error: "Catalog unavailable" });
    }
  });

  router.get("/catalog-images/:slug/:revision", async (req, res) => {
    try {
      const { slug, revision } = req.params;
      if (!revisionPattern.test(revision)) return res.status(404).end();
      const match = await lookup(slug);
      if (!match?.key || match.product.imageUrl !== "/api/public/catalog-images/" + slug + "/" + revision) {
        return res.status(404).end();
      }
      // Only the database assignment reaches storage. No path is built from request parameters.
      const { data } = await storage.readProductImage(match.key);
      if (!data.length || data.length > MAX_PRODUCT_IMAGE_BYTES) return res.status(404).end();
      const input = sharp(data, { limitInputPixels: 16_000_000, failOn: "warning" });
      const metadata = await input.metadata();
      if (!["jpeg", "png", "webp"].includes(metadata.format) || (metadata.pages ?? 1) !== 1) return res.status(404).end();
      const output = await input.autoOrient().resize(960, 960, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 }).toBuffer();
      res.set({ "Content-Type": "image/webp", "Content-Length": String(output.length) });
      return res.end(req.method === "HEAD" ? undefined : output);
    } catch {
      return res.status(404).end();
    }
  });

  router.use((_req, res) => res.status(404).end());
  return router;
}
