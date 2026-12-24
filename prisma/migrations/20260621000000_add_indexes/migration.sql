-- Ticket.status/customerId/assignedToId indexes moved to 20260621011500_add_ticket_indexes:
-- the later 20260621011401_add_technicians migration recreates the Ticket table
-- (SQLite RedefineTables to add the assignedToId FK), which drops any indexes built
-- on it here — and assignedToId doesn't exist as a column yet at this point anyway.

-- Index on Invoice.squareOrderId (covers webhook lookup by order ID)
CREATE INDEX IF NOT EXISTS "Invoice_squareOrderId_idx" ON "Invoice" ("squareOrderId");
