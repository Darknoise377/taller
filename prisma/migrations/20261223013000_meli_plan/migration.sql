BEGIN;
ALTER TABLE "MeliListing" ADD COLUMN "priceGuard" TEXT, ADD COLUMN "priceBusyUntil" TIMESTAMP(3);
CREATE TABLE "MeliPriceReview" (
  "id" TEXT PRIMARY KEY,
  "itemId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'proposed',
  "proposal" JSONB NOT NULL,
  "previousGuard" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "MeliPriceReview_sellerId_createdAt_idx" ON "MeliPriceReview"("sellerId","createdAt");
CREATE INDEX "MeliPriceReview_itemId_status_idx" ON "MeliPriceReview"("itemId","status");
COMMIT;
