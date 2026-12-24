-- Session revocation: every session token carries the account's version at
-- sign-in. Bumping it (password reset, deactivation, role change) makes all
-- of that account's existing sessions invalid on their next request.
ALTER TABLE "Technician" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- The single owner/admin login has no Technician row, so its version lives
-- in the Setting table, following the existing key/value pattern.
INSERT INTO "Setting" ("key", "value")
SELECT 'admin_session_version', '0'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'admin_session_version');
