CREATE TABLE "MeliReturnEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "sellerId" TEXT NOT NULL,
  "meliOrderId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "actorId" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "lines" JSONB NOT NULL,
  "kits" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MeliReturnEvent_meliOrderId_fkey" FOREIGN KEY ("meliOrderId")
    REFERENCES "MeliOrder"("meliOrderId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MeliReturnEvent_meliOrderId_sequence_key" ON "MeliReturnEvent"("meliOrderId", "sequence");
CREATE INDEX "MeliReturnEvent_sellerId_createdAt_idx" ON "MeliReturnEvent"("sellerId", "createdAt");
