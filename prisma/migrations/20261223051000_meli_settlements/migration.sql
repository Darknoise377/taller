CREATE TABLE "MeliSettlement" (
    "meliOrderId" TEXT NOT NULL PRIMARY KEY,
    "sellerId" TEXT NOT NULL,
    "reference" TEXT,
    "amount" DECIMAL(16,2),
    "credited" DATE,
    "version" INTEGER NOT NULL,
    "history" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MeliSettlement_meliOrderId_fkey" FOREIGN KEY ("meliOrderId")
        REFERENCES "MeliOrder"("meliOrderId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MeliSettlement_consistency" CHECK (
        ("reference" IS NULL AND "amount" IS NULL AND "credited" IS NULL) OR
        ("reference" IS NOT NULL AND "amount" IS NOT NULL AND "credited" IS NOT NULL)
    )
);
CREATE UNIQUE INDEX "MeliSettlement_sellerId_reference_key" ON "MeliSettlement"("sellerId", "reference");
