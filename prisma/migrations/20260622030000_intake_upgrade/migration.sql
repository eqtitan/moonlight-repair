-- Customer: split name into first/last (keep name as display field)
ALTER TABLE "Customer" ADD COLUMN "firstName" TEXT;
ALTER TABLE "Customer" ADD COLUMN "lastName" TEXT;

-- Backfill: first token -> firstName, remainder -> lastName
UPDATE "Customer" SET
  "firstName" = CASE WHEN instr("name", ' ') > 0 THEN substr("name", 1, instr("name", ' ') - 1) ELSE "name" END,
  "lastName"  = CASE WHEN instr("name", ' ') > 0 THEN substr("name", instr("name", ' ') + 1) ELSE '' END;

-- Seed configurable device types (newline-delimited)
INSERT INTO "Setting" ("key", "value")
SELECT 'device_types', 'Desktop
Laptop
Phone
Tablet
Other'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'device_types');

-- Seed common condition notes (newline-delimited)
INSERT INTO "Setting" ("key", "value")
SELECT 'condition_notes', 'Cracked screen
Screen scratches
Dents or dings on chassis
Won''t power on
No charger provided
Battery swollen
Liquid damage present
Missing screws
Missing or damaged keys
Cracked back or housing
Loose or damaged hinge
Damaged ports
Fan noise / overheating
No password provided
Password provided
Data backup requested
No data backup needed
Very dirty / dusty
Pre-existing damage noted
Powers on but no display'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'condition_notes');
