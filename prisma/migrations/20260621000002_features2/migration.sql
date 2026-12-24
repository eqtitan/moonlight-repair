-- Technician: login support
ALTER TABLE "Technician" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "Technician" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'TECH';
CREATE UNIQUE INDEX "Technician_email_key" ON "Technician" ("email");

-- AuditLog
CREATE TABLE "AuditLog" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "userId"     TEXT NOT NULL,
  "userName"   TEXT NOT NULL,
  "action"     TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId"   TEXT NOT NULL,
  "detail"     TEXT,
  "createdAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog" ("entityType", "entityId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog" ("createdAt");

-- Ticket: warranty
ALTER TABLE "Ticket" ADD COLUMN "warrantyDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Ticket" ADD COLUMN "warrantyExpiresAt" DATETIME;

-- Invoice: partial payments
ALTER TABLE "Invoice" ADD COLUMN "amountPaid" REAL NOT NULL DEFAULT 0;

-- Payment
CREATE TABLE "Payment" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "invoiceId" TEXT NOT NULL,
  "amount"    REAL NOT NULL,
  "method"    TEXT NOT NULL,
  "note"      TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Payment_invoiceId_idx" ON "Payment" ("invoiceId");

-- Backfill amountPaid for already-paid invoices so balances are correct
UPDATE "Invoice" SET "amountPaid" = "total" WHERE "status" = 'PAID';
