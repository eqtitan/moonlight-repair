-- What the customer said and the condition at drop-off belong to the visit,
-- not the device: a returning device gets a new ticket with its own notes.
-- They used to live only on Device, so the ticket page never showed them and
-- reusing a device would have overwritten the earlier visit's notes.
ALTER TABLE "Ticket" ADD COLUMN "reportedIssue" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "conditionNotes" TEXT;

-- Every existing ticket was created with its own device, so the device's
-- notes are that ticket's intake notes.
UPDATE "Ticket"
SET "reportedIssue"  = (SELECT d."reportedIssue"  FROM "Device" d WHERE d."id" = "Ticket"."deviceId"),
    "conditionNotes" = (SELECT d."conditionNotes" FROM "Device" d WHERE d."id" = "Ticket"."deviceId")
WHERE "deviceId" IS NOT NULL;
