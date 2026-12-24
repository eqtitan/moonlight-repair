# Importing old PC Repair Tracker data (one time)

`scripts/import-pcrt.mjs` brings customers, computers and repairs from a PC Repair Tracker (PCRT) phpMyAdmin dump into Moonlight. It re-creates the data in Moonlight's own shape and copies none of PCRT's code.

## What comes in, and what doesn't

| PCRT | Moonlight |
|---|---|
| `pc_owner` (one row per computer) | Customers, merged by phone or email (by exact name only when a row has neither), plus one Device per computer, with its make, serial and specs |
| `pc_wo` | Closed tickets with the original drop-off and pick-up dates; customer and tech notes become internal notes, plus "Billed $X on receipt #N" |
| `custsource` | Mapped onto Moonlight's referral sources; anything else becomes Other, with the original wording kept in the customer notes |

**Not imported:**
- money (old invoices, receipts, payments, deposits)
- device passwords
- card digits
- signatures, logs and PCRT users

**Protections:**
- Imported tickets get normal random codes, so old customers' status pages can't be guessed.
- Nobody is opted in to texts.
- Every imported id starts with `pcrt-`.

## Running it on the server

Run it as the app user (`-u node`), so the database never gets files owned by root that the app can't write.

1. Copy the dump to `/mnt/user/appdata/moonlight/import/` (inside the container that's `/data/import/`).
2. Take a snapshot with the usual WAL-safe backup.
3. Dry run (counts only, changes nothing):
   ```bash
   docker exec -u node moonlight node scripts/import-pcrt.mjs /data/import/pcrt.sql
   ```
4. Import, in one transaction. It refuses to run twice:
   ```bash
   docker exec -u node moonlight node scripts/import-pcrt.mjs /data/import/pcrt.sql --apply
   ```
5. Delete the dump from `/data/import/`.

## Undo

```bash
docker exec -u node moonlight node scripts/import-pcrt.mjs --undo
```

This removes every `pcrt-` row and the import marker. If tickets, devices, appointments, sales or reminders have since been added to an imported customer, it **refuses**, so real work is never lost. In that case either restore the pre-import snapshot, or pass `--force` to delete them too.
