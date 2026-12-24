-- Reissuing a voided invoice: the voided version is kept here before the
-- invoice is rebuilt. New table only, so older images still run.
CREATE TABLE "InvoiceRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" TEXT NOT NULL,
    "voidedAt" DATETIME,
    "voidedBy" TEXT,
    "reissuedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoiceRevision_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "InvoiceRevision_invoiceId_revision_key" ON "InvoiceRevision"("invoiceId", "revision");

-- One-time backfill: invoices marked paid by early versions have an amount
-- paid but no Payment rows, so the cash report and payment history miss the
-- money. Record the difference once, on the day the invoice was paid, with
-- the invoice's own method. Deterministic id, so it can never be added twice.
INSERT INTO "Payment" ("id", "invoiceId", "amount", "method", "note", "createdAt")
SELECT
    'backfill-' || i."id",
    i."id",
    ROUND(i."amountPaid" - COALESCE((SELECT SUM(p."amount") FROM "Payment" p WHERE p."invoiceId" = i."id"), 0), 2),
    COALESCE(i."paymentMethod", 'OTHER'),
    'Recorded before payments were itemized',
    COALESCE(i."paidAt", i."createdAt")
FROM "Invoice" i
WHERE i."status" IN ('PAID', 'PARTIAL')
  AND ROUND(i."amountPaid" - COALESCE((SELECT SUM(p."amount") FROM "Payment" p WHERE p."invoiceId" = i."id"), 0), 2) > 0
  AND NOT EXISTS (SELECT 1 FROM "Payment" p WHERE p."id" = 'backfill-' || i."id");
