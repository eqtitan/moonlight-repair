-- Square card payments are recorded as Payment rows by the webhook. Square's
-- payment id makes that idempotent: Square retries and sends both
-- payment.created and payment.updated, but each payment is recorded once.
-- Additive: one nullable column; NULLs don't clash in a SQLite unique index.
ALTER TABLE "Payment" ADD COLUMN "squarePaymentId" TEXT;
CREATE UNIQUE INDEX "Payment_squarePaymentId_key" ON "Payment"("squarePaymentId");
