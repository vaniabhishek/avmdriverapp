# REQUIREMENTS SPECIFICATION — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Version:** 1.0  

---

## 1. Functional Requirements

### 1.1 Splash Screen & Branding (FR-SPL)
- **FR-SPL-01:** Display the official Anshul Vidhya Mandir logo without distortion, recoloring, or alteration.
- **FR-SPL-02:** Display application name (`Anshul - Drive App`), school name (`Anshul Vidhya Mandir`), and tagline (`Learn | Lead | Shine`).
- **FR-SPL-03:** Perform lightweight startup checks (local DB init, cached vehicle list refresh if online, pending offline queue count) and navigate automatically to the Vehicle Dashboard without artificial delay.

### 1.2 Home Screen – Vehicle Dashboard (FR-HOM)
- **FR-HOM-01:** Display active vehicles fetched dynamically from the database (seeded initially with 6 School Buses and 3 Force Vehicles) in a responsive 2-column mobile grid.
- **FR-HOM-02:** Each vehicle card must display: Vehicle photograph (from Admin-configured image or clean placeholder until uploaded), Vehicle Name, Vehicle Category, and Vehicle Number (if configured).
- **FR-HOM-03:** Cache the vehicle and driver directory locally so the dashboard works even when offline.
- **FR-HOM-04:** Display a subtle offline/pending-sync banner or badge if local offline entries are waiting to sync, allowing drivers to inspect Offline Sync Status.
- **FR-HOM-05:** Display a visually distinct **Admin Card** at the bottom of the dashboard that opens the Admin Login screen.

### 1.3 Driver Mode – Fuel Entry & Submission (FR-DRV)
- **FR-DRV-01:** Selecting a vehicle card opens the Fuel Entry form with the selected vehicle pre-populated and locked for that transaction.
- **FR-DRV-02:** Provide a Driver Name dropdown populated from active drivers in the system; auto-preselect the vehicle's assigned driver if configured. Allow selection per `application_settings` rules (e.g., whether substitute drivers may be chosen).
- **FR-DRV-03:** Auto-populate **Fuel Date** in `DD-MM-YYYY` format using Indian local date (`Asia/Kolkata`). Restrict manual modification unless explicitly authorized by Admin settings; always record and preserve server-side `created_at` UTC timestamp.
- **FR-DRV-04:** Auto-populate **Fuel Time** in readable Indian local time (`Asia/Kolkata`, e.g., `01:29 PM`) without requiring manual input; preserve server-side timestamp.
- **FR-DRV-05:** **Current Odometer (KM)** numeric field must show the vehicle's latest valid odometer reading (if available), validate that the new reading is numeric and not lower than the last valid reading (or handle according to strict validation/flagging rules), calculate distance travelled, and flag unusual jumps.
- **FR-DRV-06:** **Fuel Quantity (Litres)** numeric field must accept decimals and validate value `> 0`.
- **FR-DRV-07:** **Fuel Amount (₹)** numeric field must accept decimals, validate value `> 0`, and format/display in Indian currency (`₹`).
- **FR-DRV-08:** **Fuel Receipt Photo** is mandatory. Support both live camera capture and gallery selection, show image preview, allow replacement before submission, compress image appropriately before upload, display upload progress, and block final synced submission if upload fails.
- **FR-DRV-09:** **Remarks** field must be optional free-text.
- **FR-DRV-10 (Strict Exclusion):** **Fuel Station Name** must NOT appear anywhere in the form, API payload, or UI. No unapproved extra form fields may be added.
- **FR-DRV-11 (Duplicate Prevention):** Generate a unique client idempotency key (`client_transaction_id` UUID) per form session and disable submit while in flight; backend enforces idempotency and checks near-duplicate submissions.
- **FR-DRV-12 (Confirmation Screen):** Upon successful submission (or verified local queue save), display Transaction ID (or Local Reference ID), Vehicle Name, Driver Name, Fuel Date, Fuel Quantity, Fuel Amount, and exact Submission/Sync Status, with actions to **Return to Dashboard** or **Add Another Entry**.

### 1.4 Offline Storage & Synchronization (FR-OFF)
- **FR-OFF-01:** Persist unsent fuel entries and compressed receipt image file paths securely in local SQLite storage when offline or when network upload fails.
- **FR-OFF-02:** Clearly distinguish and display exact states: `Saved Locally`, `Pending Sync`, `Synced Successfully`, `Sync Failed`. Never label an unuploaded record as `Synced Successfully`.
- **FR-OFF-03:** Automatically trigger background/foreground synchronization when internet connectivity is restored, plus provide a manual "Sync Now" trigger.
- **FR-OFF-04:** Ensure idempotent synchronization so retries never create duplicate records in PostgreSQL.
- **FR-OFF-05:** Retain `Sync Failed` records with error details so drivers/admins can retry without data loss.

### 1.5 Driver Fuel History (FR-HIS)
- **FR-HIS-01:** When enabled in `application_settings`, allow viewing previous fuel transactions for a selected vehicle directly from Driver Mode.
- **FR-HIS-02:** Display Fuel Date, Fuel Time, Odometer, Fuel Quantity, Fuel Amount, and Transaction Status.
- **FR-HIS-03:** Drivers cannot edit or delete submitted transactions.

### 1.6 Admin Authentication & Access Control (FR-AUTH)
- **FR-AUTH-01:** Admin Login screen displays official school logo, Admin title, masked Access Key input with show/hide toggle, Login button, loading indicator, and clear error feedback.
- **FR-AUTH-02:** Admin Access Key (and admin credentials) must never be hardcoded in Flutter code or stored in plaintext in the APK.
- **FR-AUTH-03:** Credentials must be verified by the backend against salted cryptographic hashes (`argon2id`/`bcrypt`), issuing short-lived JWT access tokens and revocable session tokens.
- **FR-AUTH-04:** Implement failed-login throttling (rate limits + progressive/timed lockout) and log every successful and failed login attempt in `audit_logs`.

### 1.7 Admin Dashboard (FR-ADM-DASH)
- **FR-ADM-DASH-01:** Display KPI Cards: Total Vehicles, Active Vehicles, Total Drivers, Today's Fuel Entries, Monthly Fuel Expenses (`₹`), Total Fuel Litres, and Flagged Transactions count.
- **FR-ADM-DASH-02:** Render mobile-friendly charts for: Monthly Fuel Expenses, Vehicle-wise Fuel Expenses, Vehicle-wise Fuel Consumption, and Fuel Entries Over Time.
- **FR-ADM-DASH-03:** Show dashboard sections: Recent Fuel Transactions, Flagged Transactions preview, Vehicle-wise Summaries, and Recent Administrative Activity.

### 1.8 Admin Fuel Records & Review (FR-ADM-REC)
- **FR-ADM-REC-01:** List all fuel records as mobile-friendly cards with pagination, search, sorting, and filtering by: Date Range, Vehicle, Driver, Fuel Amount range, Fuel Quantity range, Odometer range, Record Status, and Flagged Status.
- **FR-ADM-REC-02:** Record Detail screen shows full vehicle & driver metadata, formatted date/time + server timestamp, odometer & computed distance, fuel quantity & amount, receipt image (zoomable, fetched via authenticated endpoint/signed URL), remarks, anomaly flags, and audit history.
- **FR-ADM-REC-03:** Submitted fuel records cannot be silently overwritten. Any authorized administrative correction must preserve previous values in `audit_logs` and record reason/user.

### 1.9 Vehicle & Driver Management (FR-ADM-FLEET)
- **FR-ADM-FLEET-01:** CRUD + Activate/Deactivate for Vehicles: Vehicle ID, Vehicle Name, Vehicle Number, Vehicle Category, Fuel Type, Vehicle Photo upload, Assigned Driver, Status, Created/Updated dates.
- **FR-ADM-FLEET-02:** CRUD + Activate/Deactivate for Drivers: Driver ID, Driver Name, Mobile Number, Assigned Vehicle, Status, Created/Updated dates.
- **FR-ADM-FLEET-03:** Support assigning and reassigning drivers to vehicles cleanly from either Vehicle Management or Driver Management, maintaining assignment history and audit logs.
- **FR-ADM-FLEET-04:** Provide direct links to Vehicle Fuel History and Driver Fuel History from management detail screens.

### 1.10 Reports, Analytics & Exports (FR-REP)
- **FR-REP-01:** **Vehicle-wise Fuel Expense:** Vehicle, Total Litres, Total Amount, Transaction Count, Reporting Period.
- **FR-REP-02:** **Monthly Fuel Expense:** Monthly totals across all vehicles (plus drill-down).
- **FR-REP-03:** **Vehicle-wise Fuel Consumption:** Vehicle, Total Litres, Total Expense, Odometer span, Distance Travelled, Transaction Count.
- **FR-REP-04:** **Driver-wise Fuel Records:** Driver, Assigned Vehicle, Total Entries, Total Litres, Total Expense.
- **FR-REP-05:** **Fuel Efficiency:** Compute `Distance Travelled / Fuel Consumed` ONLY when sequential valid odometer data and sufficient consecutive entries exist; display an explicit disclaimer when entries are not full-tank-to-full-tank or data is insufficient (never show misleading figures).
- **FR-REP-06:** **Cost per Kilometre:** Compute `Total Expense / Distance Travelled` when valid odometer deltas exist, with data-sufficiency guards.
- **FR-REP-07:** **Anomaly Report:** Dedicated view of flagged transactions with severity/neutral labels and resolution status.
- **FR-REP-08:** Support exporting reports in **CSV**, **Excel-compatible CSV (UTF-8 BOM)**, and **XLSX**, logging every export in `audit_logs`.

### 1.11 Anomaly Monitoring & Audit Logs (FR-ANO / FR-AUD)
- **FR-ANO-01:** Automatically evaluate new/synced fuel records for anomalies: lower-than-previous odometer, suspected duplicate, unusually high fuel quantity, unusually high fuel amount, excessive entry frequency, unusual cost/km, missing receipt, and suspicious odometer jump (thresholds configurable in `application_settings`).
- **FR-ANO-02:** Use strictly neutral labels: `Requires Review`, `Unusual Entry`, `Odometer Validation`, `Duplicate Suspected`, `Quantity Review`. Never generate accusatory language.
- **FR-ANO-03:** Allow Admins to Review, add Remarks, Resolve, or Dismiss flags with recorded decision and mandatory audit log entry.
- **FR-AUD-01:** Record immutable `audit_logs` for fuel submissions, modifications, deletions (if permitted), vehicle/driver changes, admin login/failed login, settings changes, flag reviews, and report exports, capturing `action`, `actor`, `timestamp`, `record_id`, `previous_values`, and `new_values`.

---

## 2. Non-Functional Requirements

| Category | Requirement | Target / Implementation |
| :--- | :--- | :--- |
| **Usability** | Driver completion time | 30–60 seconds per fuel entry; large tap targets (`>= 48dp`), numeric keyboards, minimal scrolling. |
| **Performance** | API response latency | `< 400ms` p95 for standard CRUD & dashboard queries; `< 3s` for compressed receipt upload on 4G. |
| **Image Optimization** | Receipt & vehicle photos | Client-side compression (max ~1280–1600px longest edge, JPEG ~75–80% quality, target `< 500 KB`) before upload. |
| **Reliability & Offline** | Zero data loss on disconnect | ACID transactions in PostgreSQL; durable SQLite (`drift`) queue on device; idempotent sync keys. |
| **Security** | Transport & Storage | HTTPS/TLS 1.2+ only in production; Argon2id/bcrypt key hashing; JWT + revocable sessions; `flutter_secure_storage`; signed/proxied private file access; server-side MIME/size validation; rate limiting. |
| **Maintainability & Modularity** | Future Web CMS readiness | Clean REST API (`/api/v1/...`), strict separation of transport/service/repository layers, centralized business rules in backend. |
| **Scalability** | Fleet & records growth | Database-driven fleet/drivers, indexed PostgreSQL tables, cursor/offset pagination on all list endpoints. |
| **Observability** | Traceability | Structured JSON backend logs (request ID, error stack, timing) + database `audit_logs` for all domain actions. |
| **Compatibility** | Android OS support | Android 8.0 (API 26) through Android 15 (API 35); responsive across standard school phones (5.5"–6.8"). |
