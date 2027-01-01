-- Existing listings require review. Never infer consent from a stored image or flag.
ALTER TABLE "Product"
  ADD COLUMN "publicSlug" VARCHAR(120),
  ADD COLUMN "publicType" VARCHAR(80),
  ADD COLUMN "publicLanguage" VARCHAR(60),
  ADD COLUMN "showWhenSoldOut" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "publicImageApproved" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "Product_publicSlug_key" ON "Product"("publicSlug");
