-- Every Square payment link made for an invoice. An invoice can need a new link
-- when what's owed changes; the old order ids are kept so a payment made on an
-- old link just before it was turned off is still recorded on the invoice.
-- Additive: one new table, and one row for each link made before this table.
CREATE TABLE IF NOT EXISTS "SquareLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "squareId" TEXT,
    "orderId" TEXT NOT NULL,
    "amountCents" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME,
    CONSTRAINT "SquareLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "SquareLink_orderId_key" ON "SquareLink"("orderId");
CREATE INDEX IF NOT EXISTS "SquareLink_invoiceId_idx" ON "SquareLink"("invoiceId");
INSERT OR IGNORE INTO "SquareLink" ("id", "invoiceId", "orderId")
SELECT 'legacy-' || "id", "id", "squareOrderId" FROM "Invoice" WHERE "squareOrderId" IS NOT NULL AND "squareOrderId" <> '';
