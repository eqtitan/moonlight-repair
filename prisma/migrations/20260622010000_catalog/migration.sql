-- Catalog: turn Part into part-or-service
ALTER TABLE "Part" ADD COLUMN "kind"     TEXT    NOT NULL DEFAULT 'PART';
ALTER TABLE "Part" ADD COLUMN "taxable"  BOOLEAN NOT NULL DEFAULT 1;
ALTER TABLE "Part" ADD COLUMN "active"   BOOLEAN NOT NULL DEFAULT 1;
ALTER TABLE "Part" ADD COLUMN "rateType" TEXT;
CREATE INDEX "Part_kind_idx" ON "Part" ("kind");

-- TicketPart.quantity becomes Float (SQLite affinity stores existing ints fine;
-- no table rebuild needed — Prisma now reads/writes it as a number/float).

-- Seed a default tax rate if not already set. Setup asks for the real one.
INSERT INTO "Setting" ("key", "value")
SELECT 'tax_rate_default', '0'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'tax_rate_default');
