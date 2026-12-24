-- Ticket: ETA, time tracking
ALTER TABLE "Ticket" ADD COLUMN "estimatedCompletionDate" DATETIME;
ALTER TABLE "Ticket" ADD COLUMN "laborMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Ticket" ADD COLUMN "timerStartedAt" DATETIME;

-- TicketPhoto table for before/after photos
CREATE TABLE "TicketPhoto" (
  "id"        TEXT    NOT NULL PRIMARY KEY,
  "ticketId"  TEXT    NOT NULL,
  "filename"  TEXT    NOT NULL,
  "label"     TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TicketPhoto_ticketId_fkey"
    FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Part: reorder tracking
ALTER TABLE "Part" ADD COLUMN "onOrderQty"  INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Part" ADD COLUMN "reorderUrl"  TEXT;
