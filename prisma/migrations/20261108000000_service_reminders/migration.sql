-- Service reminders: "remind this customer about X on date Y". Sent by the
-- daily /api/cron/reminders run only while the reminders_enabled setting is
-- "true" (off by default). New tables only, so older images still run.
CREATE TABLE "ReminderTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "defaultMonths" INTEGER NOT NULL DEFAULT 6,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ReminderTemplate_name_key" ON "ReminderTemplate"("name");

CREATE TABLE "ServiceReminder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "ticketId" TEXT,
    "deviceId" TEXT,
    "templateId" TEXT,
    "dueDate" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    "sentVia" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "cancelledAt" DATETIME,
    CONSTRAINT "ServiceReminder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceReminder_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ServiceReminder_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ServiceReminder_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ReminderTemplate" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "ServiceReminder_dueDate_idx" ON "ServiceReminder"("dueDate");
CREATE INDEX "ServiceReminder_customerId_idx" ON "ServiceReminder"("customerId");
CREATE INDEX "ServiceReminder_ticketId_idx" ON "ServiceReminder"("ticketId");

-- Starter templates. {first} {device} {business} {phone} are filled in when a
-- reminder is created.
INSERT INTO "ReminderTemplate" ("id", "name", "message", "defaultMonths", "sortOrder") VALUES
  ('tpl-tune-up', 'Tune-up', 'Hi {first}, it''s been a while since we serviced your {device}. A tune-up keeps it running fast. Call {business} at {phone} to book.', 6, 10),
  ('tpl-cleaning', 'Yearly cleaning', 'Hi {first}, your {device} is due for its yearly cleaning (dust out, fans, fresh thermal paste). Call {business} at {phone} to book.', 12, 20),
  ('tpl-backup', 'Backup check', 'Hi {first}, a quick reminder from {business} to check your backups are still running on your {device}. Questions? {phone}', 3, 30);

-- Sending stays off until it's switched on from the Reminders page.
INSERT OR IGNORE INTO "Setting" ("key", "value") VALUES ('reminders_enabled', 'false');

-- Starter "common problems" pick-list (Settings → Forms). public = also
-- offered on the booking form.
INSERT OR IGNORE INTO "Setting" ("key", "value") VALUES ('common_problems', '[{"name":"Won''t turn on","public":true},{"name":"Won''t boot / stuck on logo","public":true},{"name":"Slow or freezing","public":true},{"name":"Virus or pop-ups","public":true},{"name":"Cracked screen","public":true},{"name":"Liquid spill","public":true},{"name":"Overheating or loud fan","public":true},{"name":"Battery won''t charge","public":true},{"name":"Data recovery","public":true},{"name":"Forgot password","public":false}]');
