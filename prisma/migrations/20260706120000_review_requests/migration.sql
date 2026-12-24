-- Review request feature: track when a review-request SMS/email was sent so
-- a ticket that is reopened and re-closed doesn't get asked twice.
ALTER TABLE "Ticket" ADD COLUMN "reviewRequestSentAt" DATETIME;

-- Feature toggle + configurable Google review link, following the same
-- Setting-table pattern used for Square/Twilio/SMTP config.
INSERT INTO "Setting" ("key", "value")
SELECT 'review_request_enabled', 'false'
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'review_request_enabled');

INSERT INTO "Setting" ("key", "value")
SELECT 'review_link_url', ''
WHERE NOT EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'review_link_url');
