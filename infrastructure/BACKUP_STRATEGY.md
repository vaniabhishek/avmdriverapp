# BACKUP & RECOVERY STRATEGY — ANSHUL - DRIVE APP

## 1. Database Backups (Supabase PostgreSQL)
- **Automated Daily Backups:** Enable Supabase automated daily backups (and Point-in-Time Recovery if on Pro tier).
- **Weekly Logical Export (`pg_dump`):** Schedule a weekly encrypted off-site dump:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --file="anshul-drive-$(date +%F).dump"
  ```
- **Restore Test:** Verify restore integrity quarterly into a staging Supabase/Postgres instance.

## 2. Receipt & Vehicle Photo Backups (Supabase Private Storage)
- All images live in the private `anshul-drive-private` bucket.
- Mirror `receipts/` and `vehicles/` prefixes weekly to secondary cloud/NAS cold storage using S3-compatible sync (`rclone` / Supabase storage export) using read-only backup credentials.

## 3. Secrets & Signing Key Backup
- Store `JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and Android release signing keystore (`upload-keystore.jks` + `key.properties`) securely in the school's encrypted password vault—never in Git.
