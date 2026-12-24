-- Ticket indexes, run after 20260621011401_add_technicians so the table has its
-- final shape (assignedToId column exists, and the RedefineTables rebuild that
-- migration performs has already happened — indexes created before that point
-- get dropped along with the old table).

-- Index on Ticket.status + updatedAt (covers all list queries filtered by status)
CREATE INDEX IF NOT EXISTS "Ticket_status_updatedAt_idx" ON "Ticket" ("status", "updatedAt" DESC);

-- Index on Ticket.customerId (covers customer detail ticket history)
CREATE INDEX IF NOT EXISTS "Ticket_customerId_idx" ON "Ticket" ("customerId");

-- Index on Ticket.assignedToId (covers tech workload queries)
CREATE INDEX IF NOT EXISTS "Ticket_assignedToId_idx" ON "Ticket" ("assignedToId");
