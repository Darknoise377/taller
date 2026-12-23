CREATE TABLE "MeliDispatch" (
  "sellerId" TEXT NOT NULL,
  "shipmentId" TEXT NOT NULL,
  "status" TEXT,
  "substatus" TEXT,
  "mode" TEXT,
  "logistic" TEXT,
  "tracking" TEXT,
  "deadline" TIMESTAMP(3),
  "checkedAt" TIMESTAMP(3),
  "attempted" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("sellerId", "shipmentId")
);
