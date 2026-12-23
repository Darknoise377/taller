BEGIN;
CREATE TABLE "MeliInboundOrder" (
  "id" TEXT PRIMARY KEY,
  "sellerId" TEXT NOT NULL,
  "supplier" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "dedupKey" TEXT NOT NULL,
  "expected" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open' CHECK ("status" IN ('open','received','cancelled')),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MeliInboundOrder_sellerId_dedupKey_key" ON "MeliInboundOrder"("sellerId","dedupKey");
CREATE INDEX "MeliInboundOrder_sellerId_status_expected_idx" ON "MeliInboundOrder"("sellerId","status","expected");
CREATE TABLE "MeliInboundItem" (
  "orderId" TEXT NOT NULL REFERENCES "MeliInboundOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "productId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sku" TEXT,
  "ordered" INTEGER NOT NULL CHECK ("ordered" > 0),
  "received" INTEGER NOT NULL DEFAULT 0 CHECK ("received" >= 0 AND "received" <= "ordered"),
  "unitCost" DOUBLE PRECISION CHECK ("unitCost" > 0),
  PRIMARY KEY ("orderId","productId")
);
CREATE TABLE "MeliInboundEvent" (
  "orderId" TEXT NOT NULL REFERENCES "MeliInboundOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "version" INTEGER NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("orderId","version")
);
COMMIT;
