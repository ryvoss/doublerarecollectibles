-- DropForeignKey
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_businessExpenseId_fkey";

-- DropForeignKey
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_orderCorrectionId_fkey";

-- DropForeignKey
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_showPackSnapshotId_fkey";

-- DropForeignKey
ALTER TABLE "OrderCorrectionChange" DROP CONSTRAINT "OrderCorrectionChange_orderLineId_fkey";

-- AlterTable
ALTER TABLE "SiteSettings" ALTER COLUMN "homepageSections" DROP DEFAULT;

-- AlterTable
ALTER TABLE "admin_session" ALTER COLUMN "sess" SET DATA TYPE JSONB;

-- AddForeignKey
ALTER TABLE "OrderCorrectionChange" ADD CONSTRAINT "OrderCorrectionChange_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_businessExpenseId_fkey" FOREIGN KEY ("businessExpenseId") REFERENCES "BusinessExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_orderCorrectionId_fkey" FOREIGN KEY ("orderCorrectionId") REFERENCES "OrderCorrection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_showPackSnapshotId_fkey" FOREIGN KEY ("showPackSnapshotId") REFERENCES "ShowPackSnapshot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
