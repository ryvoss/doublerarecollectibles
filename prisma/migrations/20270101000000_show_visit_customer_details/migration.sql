ALTER TABLE "ShowVisit"
  ADD COLUMN "publicVisible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "publicName" TEXT,
  ADD COLUMN "endDate" DATE,
  ADD COLUMN "eventHours" TEXT,
  ADD COLUMN "venue" TEXT,
  ADD COLUMN "address" TEXT,
  ADD COLUMN "admission" TEXT,
  ADD COLUMN "officialUrl" TEXT,
  ADD COLUMN "boothInfo" TEXT,
  ADD COLUMN "publicNote" TEXT;

-- Snapshot only previous customer fields. Never copy operational notes.
UPDATE "ShowVisit" AS v
SET "publicName" = s."name", "venue" = s."venue", "address" = s."location",
    "boothInfo" = s."boothInfo", "publicNote" = s."publicNote",
    "publicVisible" = s."publicVisible"
FROM "Show" AS s WHERE s."id" = v."showId";
