-- Technician table now created earlier in 20260620234500_add_technician_table
-- (features2 needs it to exist and sorts before this migration).

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Ticket" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketCode" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "deviceId" TEXT,
    "assignedToId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INTAKE',
    "title" TEXT NOT NULL,
    "diagnosis" TEXT,
    "resolution" TEXT,
    "quoteAmount" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "closedAt" DATETIME,
    CONSTRAINT "Ticket_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Ticket_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Ticket_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "Technician" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Ticket" ("closedAt", "createdAt", "customerId", "deviceId", "diagnosis", "id", "quoteAmount", "resolution", "status", "ticketCode", "title", "updatedAt") SELECT "closedAt", "createdAt", "customerId", "deviceId", "diagnosis", "id", "quoteAmount", "resolution", "status", "ticketCode", "title", "updatedAt" FROM "Ticket";
DROP TABLE "Ticket";
ALTER TABLE "new_Ticket" RENAME TO "Ticket";
CREATE UNIQUE INDEX "Ticket_ticketCode_key" ON "Ticket"("ticketCode");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
