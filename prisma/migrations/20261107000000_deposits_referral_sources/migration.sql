-- Deposits: money taken on a ticket before its invoice exists. Applied to the
-- invoice as Payments when it's created; any remainder stays open until it is
-- refunded. Card details are never stored (card money goes through Square).
CREATE TABLE "Deposit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "method" TEXT NOT NULL,
    "note" TEXT,
    "takenBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAmount" REAL NOT NULL DEFAULT 0,
    "invoiceId" TEXT,
    "appliedAt" DATETIME,
    "refundedAmount" REAL NOT NULL DEFAULT 0,
    "refundedAt" DATETIME,
    CONSTRAINT "Deposit_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Deposit_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "Deposit_ticketId_idx" ON "Deposit"("ticketId");

-- "How did you hear about us?" sources, managed in Settings.
CREATE TABLE "ReferralSource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ReferralSource_name_key" ON "ReferralSource"("name");

INSERT INTO "ReferralSource" ("id", "name", "sortOrder") VALUES
    ('ref-google', 'Google search', 10),
    ('ref-facebook', 'Facebook', 20),
    ('ref-word-of-mouth', 'Friend or family', 30),
    ('ref-repeat', 'Repeat customer', 40),
    ('ref-sign', 'Saw the sign', 50),
    ('ref-other', 'Other', 90);

-- Additive and nullable: an older build that doesn't know the column ignores
-- it. ADD COLUMN instead of a table rebuild keeps every existing Customer row
-- (and the tickets/devices that point at it) untouched.
ALTER TABLE "Customer" ADD COLUMN "referralSourceId" TEXT REFERENCES "ReferralSource" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A Payment created by applying a deposit points back at it, so the daily
-- cash report counts that money on the day the deposit was taken, not twice.
ALTER TABLE "Payment" ADD COLUMN "depositId" TEXT;
