-- Shop board: sticky notes / to-dos and benches (where a machine is).
-- New tables plus one nullable column, so older images still run.
CREATE TABLE "StickyNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "body" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OTHER',
    "dueDate" TEXT,
    "customerId" TEXT,
    "ticketId" TEXT,
    "assignedToId" TEXT,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" DATETIME,
    "doneBy" TEXT,
    CONSTRAINT "StickyNote_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StickyNote_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StickyNote_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "Technician" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "StickyNote_doneAt_idx" ON "StickyNote"("doneAt");
CREATE INDEX "StickyNote_ticketId_idx" ON "StickyNote"("ticketId");

CREATE TABLE "Bench" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'zinc',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Bench_name_key" ON "Bench"("name");

INSERT INTO "Bench" ("id", "name", "color", "sortOrder") VALUES
  ('bench-1', 'Bench 1', 'violet', 10),
  ('bench-2', 'Bench 2', 'blue', 20),
  ('bench-shelf-a', 'Shelf A', 'zinc', 30),
  ('bench-parts', 'Waiting for parts', 'amber', 40),
  ('bench-ready', 'Ready shelf', 'emerald', 50);

ALTER TABLE "Ticket" ADD COLUMN "benchId" TEXT REFERENCES "Bench" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
