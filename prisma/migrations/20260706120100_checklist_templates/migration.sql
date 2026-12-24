-- Diagnostic checklist templates (reusable per device type) and the
-- per-ticket checklist snapshot copied from a template at intake time.
CREATE TABLE "ChecklistTemplate" (
  "id"             TEXT NOT NULL PRIMARY KEY,
  "name"           TEXT NOT NULL,
  "deviceTypeHint" TEXT,
  "active"         BOOLEAN NOT NULL DEFAULT 1,
  "createdAt"      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "ChecklistTemplateItem" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "templateId" TEXT NOT NULL,
  "label"      TEXT NOT NULL,
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ChecklistTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "TicketChecklistItem" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "ticketId"  TEXT NOT NULL,
  "label"     TEXT NOT NULL,
  "checked"   BOOLEAN NOT NULL DEFAULT 0,
  "note"      TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TicketChecklistItem_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "TicketChecklistItem_ticketId_idx" ON "TicketChecklistItem" ("ticketId");
