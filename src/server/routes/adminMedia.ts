import { Router } from "express";
import type { SiteAssetType } from "../../shared/publicSite";

type AdminMediaSource = {
  hasSiteAsset: (type: SiteAssetType, key: string) => Promise<boolean>;
  hasProductImage: (id: number, key: string) => Promise<boolean>;
  readSiteAsset: (key: string) => Promise<{ data: Buffer; mimeType: string }>;
  readProductImage: (key: string) => Promise<{ data: Buffer; mimeType: string }>;
};

export function createAdminMediaRouter(source: AdminMediaSource) {
  const router = Router();

  router.get("/site-assets/:assetSlug/:fileName", async (req, res) => {
    const assetTypes: Record<string, SiteAssetType> = {
      "primary-logo": "PRIMARY_LOGO",
      favicon: "FAVICON",
      "hero-image": "HERO_IMAGE",
    };
    const assetType = assetTypes[req.params.assetSlug];
    const fileName = req.params.fileName;
    if (!Object.hasOwn(assetTypes, req.params.assetSlug) || !assetType || typeof fileName !== "string") return res.status(404).end();

    const imageKey = `site-assets/${req.params.assetSlug}/${fileName}`;
    try {
      if (!await source.hasSiteAsset(assetType, imageKey)) return res.status(404).end();

      const image = await source.readSiteAsset(imageKey);
      res.set({
        "Cache-Control": "private, no-store",
        "Content-Length": String(image.data.length),
        "Content-Type": image.mimeType,
        "X-Content-Type-Options": "nosniff",
      });
      return res.send(image.data);
    } catch {
      return res.status(404).end();
    }
  });

  router.get("/product-images/:productId/:fileName", async (req, res) => {
    const productId = Number(req.params.productId);
    const fileName = req.params.fileName;
    if (!Number.isSafeInteger(productId) || productId <= 0 || typeof fileName !== "string") {
      return res.status(404).end();
    }

    const imageKey = `products/${productId}/${fileName}`;
    try {
      // Only serve a generated key that is still assigned to this Product.
      if (!await source.hasProductImage(productId, imageKey)) return res.status(404).end();

      const image = await source.readProductImage(imageKey);
      res.set({
        "Cache-Control": "private, no-store",
        "Content-Length": String(image.data.length),
        "Content-Type": image.mimeType,
        "X-Content-Type-Options": "nosniff",
      });
      return res.send(image.data);
    } catch {
      return res.status(404).end();
    }
  });

  return router;
}
