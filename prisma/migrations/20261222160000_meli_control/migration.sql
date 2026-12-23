BEGIN;
ALTER TABLE "Job" ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "lastError" TEXT;
CREATE INDEX "Job_status_nextAttemptAt_idx" ON "Job"("status", "nextAttemptAt");
ALTER TABLE "MeliConfig" ADD COLUMN "fixedCostMode" TEXT NOT NULL DEFAULT 'unconfirmed',
    ADD COLUMN "logisticType" TEXT, ADD COLUMN "ordersThrough" TIMESTAMP(3), ADD COLUMN "lastRun" JSONB;
ALTER TABLE "MeliListing" ADD COLUMN "pausedByStock" BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN "quote" JSONB;
ALTER TABLE "MeliOrder" ADD COLUMN "purchaseCost" DOUBLE PRECISION, ADD COLUMN "operatingCost" DOUBLE PRECISION,
    ADD COLUMN "stockState" TEXT NOT NULL DEFAULT 'pending', ADD COLUMN "stockSnapshot" JSONB,
    ADD COLUMN "remoteUpdatedAt" TIMESTAMP(3);
-- Preserve prior debits. Never replay historical paid orders on migration.
UPDATE "MeliOrder" SET "stockState" = 'legacy'
WHERE status IN ('paid','payment_required','partially_refunded','refunded','cancelled');
CREATE INDEX "MeliOrder_shipmentId_idx" ON "MeliOrder"("shipmentId");
CREATE TABLE "MeliPublicationGuard" ("key" TEXT PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "remoteId" TEXT);
COMMIT;
