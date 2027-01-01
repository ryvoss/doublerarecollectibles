-- Restore the four historical delete guards atomically after the previously applied drift migration.
BEGIN;
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_businessExpenseId_fkey";
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_orderCorrectionId_fkey";
ALTER TABLE "FundEntry" DROP CONSTRAINT "FundEntry_showPackSnapshotId_fkey";
ALTER TABLE "OrderCorrectionChange" DROP CONSTRAINT "OrderCorrectionChange_orderLineId_fkey";
ALTER TABLE "OrderCorrectionChange" ADD CONSTRAINT "OrderCorrectionChange_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_businessExpenseId_fkey" FOREIGN KEY ("businessExpenseId") REFERENCES "BusinessExpense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_orderCorrectionId_fkey" FOREIGN KEY ("orderCorrectionId") REFERENCES "OrderCorrection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FundEntry" ADD CONSTRAINT "FundEntry_showPackSnapshotId_fkey" FOREIGN KEY ("showPackSnapshotId") REFERENCES "ShowPackSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
