-- ErrorLog
CREATE TABLE "ErrorLog" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "context"   TEXT NOT NULL,
  "message"   TEXT NOT NULL,
  "stack"     TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ErrorLog_createdAt_idx" ON "ErrorLog" ("createdAt");

-- Communication
CREATE TABLE "Communication" (
  "id"         TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT,
  "ticketId"   TEXT,
  "channel"    TEXT NOT NULL,
  "recipient"  TEXT NOT NULL,
  "subject"    TEXT,
  "body"       TEXT NOT NULL,
  "status"     TEXT NOT NULL,
  "createdAt"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Communication_customerId_idx" ON "Communication" ("customerId");
CREATE INDEX "Communication_ticketId_idx" ON "Communication" ("ticketId");
CREATE INDEX "Communication_createdAt_idx" ON "Communication" ("createdAt");
