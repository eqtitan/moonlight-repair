-- TicketPart.quantity becomes a real REAL column.
--
-- 20260622010000_catalog changed it to Float in schema.prisma only, on the
-- theory that SQLite's type affinity was enough. SQLite does store 1.5, but
-- the Prisma SQLite adapter reads an INTEGER-declared column as a whole
-- number, so hourly services billed 1.5 h as 1 h on tickets and invoices.
-- SQLite can't change a column's type in place, so the table is rebuilt with
-- every current column, foreign key and default, and the rows are copied over
-- unchanged (existing values, fractional or not, keep their exact value).
--
-- Written to be re-runnable: the scratch table is dropped first, so a run
-- that died part-way can't leave a "table already exists" behind.
PRAGMA foreign_keys=OFF;
BEGIN;
DROP TABLE IF EXISTS "new_TicketPart";
CREATE TABLE "new_TicketPart" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "unitPriceAtSale" REAL NOT NULL,
    "stockCommitted" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "TicketPart_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TicketPart_partId_fkey" FOREIGN KEY ("partId") REFERENCES "Part" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_TicketPart" ("id", "ticketId", "partId", "quantity", "unitPriceAtSale", "stockCommitted")
SELECT "id", "ticketId", "partId", "quantity", "unitPriceAtSale", "stockCommitted" FROM "TicketPart";
DROP TABLE "TicketPart";
ALTER TABLE "new_TicketPart" RENAME TO "TicketPart";
COMMIT;
PRAGMA foreign_keys=ON;
