CREATE TABLE "MeliStockDay" (
  "sellerId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "itemId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "mixed" BOOLEAN NOT NULL DEFAULT false,
  "readings" JSONB NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MeliStockDay_pkey" PRIMARY KEY ("sellerId", "day", "itemId"),
  CONSTRAINT "MeliStockDay_readings_object" CHECK (jsonb_typeof("readings") = 'object')
);
