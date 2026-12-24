-- Workbench integration (0.9.0): pairing codes/tokens and ticket files.
-- New tables only, so older images still run on this database.
CREATE TABLE "TicketFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TicketFile_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WorkbenchPairing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "tokenHash" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "codeExpiresAt" DATETIME NOT NULL,
    "redeemedAt" DATETIME,
    "tokenExpiresAt" DATETIME,
    "revokedAt" DATETIME,
    CONSTRAINT "WorkbenchPairing_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WorkbenchPairing_tokenHash_key" ON "WorkbenchPairing"("tokenHash");
CREATE INDEX "WorkbenchPairing_codeHash_idx" ON "WorkbenchPairing"("codeHash");
