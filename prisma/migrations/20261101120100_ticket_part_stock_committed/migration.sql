-- Parts on a ticket now come out of stock when the repair starts, not when
-- they're added to a quote (a declined quote used to leave stock wrong).
-- This flag records whether a line's stock has been taken. Every existing
-- line was deducted when it was added, so they all start as committed, and
-- an older build that doesn't know the column gets the same default.
ALTER TABLE "TicketPart" ADD COLUMN "stockCommitted" BOOLEAN NOT NULL DEFAULT true;
