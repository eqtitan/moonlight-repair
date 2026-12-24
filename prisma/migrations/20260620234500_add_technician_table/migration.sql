-- Base Technician table, split out of 20260621011401_add_technicians so it exists
-- before 20260621000002_features2 (which ALTERs Technician to add passwordHash/role)
-- — that migration sorts before add_technicians but depends on this table existing.
CREATE TABLE IF NOT EXISTS "Technician" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
