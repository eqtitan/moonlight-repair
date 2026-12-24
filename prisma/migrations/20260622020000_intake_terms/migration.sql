-- Ticket: intake authorization tracking
ALTER TABLE "Ticket" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "authSignedAt" DATETIME;

-- Seed editable intake terms (DRAFT — have a local attorney review it).
INSERT INTO "Setting" ("key", "value")
SELECT 'intake_terms_version', '1'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'intake_terms_version');

INSERT INTO "Setting" ("key", "value")
SELECT 'intake_terms', 'REPAIR AUTHORIZATION & TERMS

By signing below, I authorize the above business to inspect, diagnose, and perform repair services on the device described above, including accessing its contents using any password or PIN I provide.

DATA: I understand that repair or diagnostic work may result in the loss, corruption, or disclosure of data. I am solely responsible for backing up my own data before service. The business is not responsible or liable for any loss, corruption, or disclosure of data.

LIMITATION OF LIABILITY: The total liability of the business for any claim arising from this service is limited to the amount I paid for the service. The business is not liable for any indirect, incidental, or consequential damages.

DIAGNOSTIC FEE: A non-refundable diagnostic fee may apply even if the device cannot be repaired or I decline the recommended repair.

ESTIMATES: Quoted prices are estimates. I will be contacted for approval before charges materially exceed the estimate.

PARTS: Repairs may use new or refurbished parts. Replaced parts may be disposed of unless I request their return at drop-off.

UNCLAIMED DEVICES: Devices not picked up within 60 days after I am notified the work is complete are considered abandoned. Abandoned devices may be sold or disposed of to recover unpaid charges, as permitted by applicable law and after any notice that law requires.

WARRANTY: Any repair warranty covers only the specific repair performed, for the stated period, and excludes unrelated or pre-existing issues, accidental damage, and software/data problems.

I have read and agree to these terms.'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'intake_terms');
