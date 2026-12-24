-- 20260621011401_add_technicians rebuilds the Ticket table (RedefineTables,
-- to add the assignedToId FK) using a hardcoded "new_Ticket" column list that
-- predates 20260621000001_features and 20260621000002_features2 -- both of
-- which sort earlier and add columns to Ticket via plain ALTER TABLE. Those
-- columns exist right up until add_technicians's DROP TABLE "Ticket" /
-- RENAME "new_Ticket" TO "Ticket" step, which silently discards any column
-- not in its own hardcoded list. A fresh
-- bootstrap through this migration chain ends up missing these 5 columns
-- entirely, even though `node migrate.js` reports every migration as
-- "Applied" with no error.
--
-- Safe on databases that already have these columns --
-- migrate.js treats "duplicate column name" as already-satisfied rather than
-- a hard failure.
ALTER TABLE "Ticket" ADD COLUMN "estimatedCompletionDate" DATETIME;
ALTER TABLE "Ticket" ADD COLUMN "laborMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Ticket" ADD COLUMN "timerStartedAt" DATETIME;
ALTER TABLE "Ticket" ADD COLUMN "warrantyDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Ticket" ADD COLUMN "warrantyExpiresAt" DATETIME;
