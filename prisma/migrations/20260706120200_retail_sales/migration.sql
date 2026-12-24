-- Walk-in / retail POS sale: a ticket-less transaction for selling parts or
-- accessories directly to a customer (who may be anonymous).
CREATE TABLE "RetailSale" (
  "id"            TEXT NOT NULL PRIMARY KEY,
  "customerId"    TEXT,
  "guestName"     TEXT,
  "subtotal"      REAL NOT NULL,
  "taxRate"       REAL NOT NULL DEFAULT 0,
  "taxAmount"     REAL NOT NULL,
  "total"         REAL NOT NULL,
  "paymentMethod" TEXT NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'COMPLETED',
  "notes"         TEXT,
  "createdAt"     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RetailSale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "RetailSaleItem" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "saleId"    TEXT NOT NULL,
  "partId"    TEXT NOT NULL,
  "quantity"  REAL NOT NULL,
  "unitPrice" REAL NOT NULL,
  CONSTRAINT "RetailSaleItem_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "RetailSale" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RetailSaleItem_partId_fkey" FOREIGN KEY ("partId") REFERENCES "Part" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RetailSale_customerId_idx" ON "RetailSale" ("customerId");
CREATE INDEX "RetailSaleItem_saleId_idx" ON "RetailSaleItem" ("saleId");
CREATE INDEX "RetailSaleItem_partId_idx" ON "RetailSaleItem" ("partId");
