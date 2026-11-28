# IMPLEMENTATION PLAN — REPORT MODULE, BILINGUAL UPGRADE, FCM NOTIFICATIONS & OFFICIAL BRANDING

**Application:** Anshul – Drive App  
**Organisation:** Anshul Vidhya Mandir Higher Secondary School, C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.)  
**Target Scope:** Incremental upgrade of existing live backend (`backend/`), Supabase PostgreSQL (`database/`), and Flutter Android app (`mobile/`) without rebuilding from scratch or deleting existing records.  

---

## 1. Architectural Guardrails & Non-Destructive Constraints

1. **Preserve Existing Data & Flows:** Keep all existing Supabase tables, vehicle records (`Bus 01`–`Bus 06`, `Force 01`–`Force 03`), fixed vehicle-driver assignments, `admin_users` / `admin_sessions` authentication, Blue/Yellow school theme, and bottom navigation structure intact.
2. **Strict Vehicle-Driver Lock:** Each vehicle has one fixed assigned driver in `vehicles.assigned_driver_id`. Remove manual driver exchange in Driver Mode and remove driver-wise reports from Reports UI.
3. **Strict Full-Tank-to-Full-Tank Method:** Every fuel entry is treated as a complete refill. No Full/Partial tank selector will be added.
4. **Single Source of Truth for Calculations:** Centralize all Gap, Distance, Mileage, and Totals logic in one backend `FuelCalculationService` (and matching display helpers) so Dashboard, Records, Alerts, Notifications, Reports, and Exports (`PDF`, `.xlsx`, `CSV`) always match 1:1.

---

## 2. Database Upgrades (Additive, Zero Data Loss)

Add a single forward SQL migration (`database/migrations/003_v2_calculations_and_notifications.sql`):

1. **`vehicles` table:**
   - Add `tank_capacity_litres NUMERIC(8,2) NULL CHECK (tank_capacity_litres > 0)` (optional per-vehicle capacity for abnormal quantity flagging).
2. **`fuel_records` table:**
   - Add `fuel_filling_gap_days INTEGER NULL` (calendar day difference from preceding valid transaction of same vehicle).
   - Add `mileage_km_per_litre NUMERIC(8,2) NULL` (`distance_travelled_km / fuel_quantity_litres` for valid consecutive entries; `NULL` for first entry or invalid odometer).
   - Add `effective_price_per_litre NUMERIC(8,2) GENERATED ALWAYS AS (ROUND(fuel_amount_inr / fuel_quantity_litres, 2)) STORED` (or computed column) for price-anomaly checks.
   - Add index `idx_fuel_records_vehicle_chrono ON fuel_records (vehicle_id, fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC) WHERE record_status <> 'CANCELLED'`.
   - Backfill `previous_odometer_km`, `distance_travelled_km`, `fuel_filling_gap_days`, and `mileage_km_per_litre` for any existing rows using chronological window recalculation.
3. **`application_settings` defaults:**
   - Add `minMileageKmPerLitre`, `maxMileageKmPerLitre`, `minFuelPricePerLitreInr`, `maxFuelPricePerLitreInr` inside `anomaly_thresholds`.
4. **Notification Tables (2 minimal purpose-built tables):**
   - `admin_device_tokens`: `id`, `admin_user_id (FK)`, `session_id (FK -> admin_sessions)`, `fcm_token UNIQUE`, `platform`, `preferred_language ('en'|'hi')`, `is_active`, `last_seen_at`, `created_at`, `updated_at`.
   - `admin_notifications`: `id`, `admin_user_id (FK)`, `fuel_record_id (FK)`, `notification_type ('FUEL_ENTRY'|'ANOMALY_ALERT')`, `vehicle_id (FK)`, `payload_json JSONB`, `is_read`, `is_cleared`, `read_at`, `created_at`, with `UNIQUE (admin_user_id, fuel_record_id, notification_type)` to guarantee zero duplicate notifications.

---

## 3. Backend Upgrades (`backend/src/`)

### 3.1 Centralized `FuelCalculationService` (`modules/fuel-records/fuelCalculation.service.ts`)
- **Chronological Ordering:** Deterministic sort `(fuel_date_ist, fuel_time_ist, captured_at, created_at)`.
- **Per-Transaction Formulas:**
  - `Gap (Days)` = Calendar date diff `(current fuel_date_ist - previous fuel_date_ist)` (`0` if same day; `null` if no prior valid record).
  - `Kilometres` = `current odometer_km - previous odometer_km` (`null` if first record).
  - `Mileage (km/L)` = `Kilometres / current fuel_quantity_litres` (`null` if first record or `Kilometres <= 0`).
- **Chain Recalculation (`recalculateVehicleChain(txDb, vehicleId)`):**
  - Executed atomically inside PostgreSQL transactions whenever an Admin adds, edits, backdates, or deletes/cancels a historical fuel entry, updating `previous_odometer_km`, `distance_travelled_km`, `fuel_filling_gap_days`, and `mileage_km_per_litre` for all subsequent valid entries of that vehicle.

### 3.2 Validation & Anomaly Rule Enhancements
- **Date Validation:** Reject future fuel filling dates (`fuel_date_ist > today IST`); validate `fromDate <= toDate` on reports.
- **Odometer Rules:** Reject `< 0` and `< previous valid reading`; flag **identical consecutive readings** (`odometer == previous`) as `Odometer Validation`; flag unusually high distance jumps; restrict historical odometer edits to authorized Admin endpoints with audit logging.
- **Quantity & Price Rules:** Support decimals `> 0`; check against vehicle-specific `tank_capacity_litres` (falling back to global threshold); flag abnormal `fuel_amount_inr / fuel_quantity_litres` (effective diesel/petrol price) and abnormal `mileage_km_per_litre`.
- **Admin Historical Edit/Delete Endpoints:**
  - `POST /api/v1/fuel-records/admin` (backdated/historical insertion by Admin)
  - `PATCH /api/v1/fuel-records/:id` (authorized correction with mandatory `audit_logs` diff + chain recalculation)
  - `DELETE /api/v1/fuel-records/:id` (soft-cancel to `CANCELLED` + chain recalculation + audit log, excluded from official totals).

### 3.3 Redesigned Reports & Export Engine (`modules/reports/`)
- **`GET /api/v1/reports/bus-wise?vehicleId=&fromDate=&toDate=`**
  - Retrieves the immediately preceding valid transaction *before `fromDate`* strictly as calculation reference (never included in financial totals).
  - Returns exact columns: `S.No.`, `Date`, `Gap (Days)`, `Previous Reading`, `Current Reading`, `KM`, `Fuel (L)`, `Average (km/L)`, `Amount (₹)` (with `null`/`N/A` on first-ever entry).
  - Returns 5 Summary Metrics:
    - `averageGapDays`
    - `totalKilometres`
    - `overallMileageKmPerLitre` = `totalEligibleKm / totalEligibleLitres` (never simple average; excludes rows without valid preceding reading from mileage calc while keeping their fuel & amount in totals)
    - `totalFuelLitres`
    - `totalFuelAmountInr` (sum of stored DB amounts).
- **`GET /api/v1/reports/monthly?month=&year=`**
  - Defaults to current IST month/year.
  - Uses `fuel_date_ist` (never `created_at`).
  - Lists every registered vehicle once (Buses + Force vehicles), showing `0` L and `₹0` when no transactions occurred, and including inactive vehicles when applicable.
  - Returns only: `S.No.`, `Vehicle Name`, `Total Fuel (Litres)`, `Total Amount (₹)`, plus `grandTotalLitres` and `grandTotalAmountInr`.
- **Unified Export Endpoint (`GET /api/v1/reports/export`):**
  - Supports `reportType=bus_wise|monthly`, `format=pdf|xlsx|csv`, and `lang=en|hi`.
  - **PDF (`pdfkit`):** A4 layout with embedded school logo, `Anshul Vidhya Mandir Higher Secondary School`, `Anshul – Drive App`, localized headings/labels, bundled **Noto Sans + Noto Sans Devanagari** fonts so Hindi renders crisply, complete table, and final summary/grand totals.
  - **Excel (`.xlsx` via `exceljs`):** Metadata header block + table with **true numeric cells** (`typeof number`) and Indian number formatting (`#,##0.00`).
  - **CSV:** UTF-8 with BOM (`\uFEFF`) so Hindi text and `₹` open cleanly in Excel.

### 3.4 Real-Time Push Notification Service (`modules/notifications/`)
- Integrate `firebase-admin` (loaded strictly from server environment variable `FIREBASE_SERVICE_ACCOUNT_JSON`, never in APK; graceful fallback to DB notification history if env var absent in local dev).
- On successful commit of a new fuel entry (`replayed === false` only):
  - Persist `admin_notifications` rows (`UNIQUE (admin_user_id, fuel_record_id, notification_type)`) for active admins.
  - Dispatch FCM push to each active `admin_device_tokens` row, formatted in that admin device's `preferred_language` (`en` or `hi`) with `Vehicle`, `Date & Time`, `Fuel Filled`, `Amount`, `Current Reading`, `Distance Travelled`, and `Mileage` (`N/A` if first entry), plus `fuelRecordId` in `data` for deep-linking.
  - If `is_flagged === true`, also send an `ANOMALY_ALERT` warning notification.
  - Deactivate invalid/unregistered FCM tokens automatically and revoke session's token on `/auth/admin/logout`.
- Endpoints: `POST /notifications/register-token`, `DELETE /notifications/unregister-token`, `PATCH /notifications/language`, `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, `DELETE /notifications/clear`.

---

## 4. Flutter Mobile App Upgrades (`mobile/lib/`)

### 4.1 Centralized Bilingual Localization (`English | हिंदी`)
- Add `AppLocaleNotifier` (Riverpod) persisted in `LocalAppDatabase` (`bootstrap_cache` key `app_locale`), switching instantly in-place without app restart and preserving in-progress form `TextEditingController` values.
- Add `GlobalLanguageToggle` (`EN | हिंदी` segmented pill) to the AppBar on all 9 required screens:
  1. Main Homepage (`VehicleDashboardScreen`)
  2. Individual Vehicle Fuel Entry (`FuelEntryScreen`)
  3. Vehicle Fuel History (`VehicleHistoryScreen`)
  4. Admin Dashboard (`AdminShellScreen` AppBar covers Dashboard, Records, Fleet, Alerts, Reports, Settings/More!)
  5. Record Details, Notification Centre, and Offline Queue screens.
- Translate all UI labels, buttons, validation messages, dialogs, alerts, and table headers using a centralized dictionary (`AppStrings`) covering all 12 driver terms and all admin labels while never translating vehicle names, plate numbers, driver names, or stored numbers.

### 4.2 Driver Mode & Branding Updates
- **Fixed Driver Lock:** In `FuelEntryScreen`, display the vehicle's fixed assigned driver read-only (no driver exchange selector); disable Submit button while request is in flight (`clientTransactionId` UUID idempotency preserved); show Mileage & KM preview where applicable; show `N/A` cleanly when no previous reading exists.
- **Official Logo & School Identity:**
  - Update strings to `Anshul – Drive App`, `Anshul Vidhya Mandir Higher Secondary School`, `C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.)`.
  - Use the provided high-resolution official logo asset across Launcher Icon (Android Adaptive Icon with proper safe-zone padding), Splash Screen, Homepage Header, Driver Fuel Entry header, Admin Login, Admin Dashboard header, Reports header, Settings & **About Application** card, PDF header, and monochrome notification icon (`ic_stat_notify`). Remove any unused demo launcher/logo assets once replaced.

### 4.3 Redesigned Admin Reports, Responsive Layout & Notifications UI
- **Reports & Export (`AdminReportsScreen`):**
  - Remove the 7-option dropdown; render 2 prominent toggle cards/buttons: **Bus-wise Report** and **Monthly Report**.
  - **Bus-wise View:** Vehicle dropdown, From/To Date pickers, **Generate Report**, **Reset Filters**, 5 responsive summary cards (`Wrap` / `LayoutBuilder` so zero `RenderFlex` overflow on 320dp–412dp phones or in Hindi), horizontally scrollable `DataTable` (`S.No.` .. `Amount (₹)`), and 3 export buttons: **Download PDF**, **Download Excel (.xlsx)**, **Download CSV**.
  - **Monthly View:** Month & Year dropdowns (current month/year default), **Generate Report**, horizontally scrollable table (`S.No. | Vehicle Name | Total Fuel (Litres) | Total Amount (₹)`), Grand Total cards, and the same 3 export buttons.
- **Historical Correction UI (`AdminFuelRecordsScreen`):** Allow authorized Admin to add backdated entry or edit/cancel a fuel record with confirmation dialog (triggering backend chain recalculation).
- **Vehicle Tank Capacity (`AdminFleetScreen`):** Optional `Tank Capacity (L)` field in Add/Edit Vehicle dialog.
- **Notification Centre (`AdminNotificationsScreen`):**
  - Bell icon with live unread count badge on Admin Dashboard AppBar.
  - Lists notifications newest-first with unread indicator, vehicle & fuel details, **Mark All as Read**, **Clear Notification History** (never touches `fuel_records`), and direct tap navigation to `AdminFuelRecordDetailScreen(recordId)`.
- **FCM Client Integration (`NotificationService`):**
  - Requests Android 13+ `POST_NOTIFICATIONS` permission on Admin login.
  - Configures Android channels (`fuel_entries_channel`, `anomaly_alerts_channel`), handles foreground local notification display, background tap, and cold-start tap deep-linking.

---

## 5. Implementation Phases & Verification Plan

1. **Step A (Database & Backend Core):** Create migration `003`, `FuelCalculationService`, historical recalculation, updated validation/anomalies, redesigned `bus-wise` & `monthly` reports, PDF/XLSX/CSV export with Noto Devanagari fonts, and notifications module. Add comprehensive Vitest integration tests covering all 15 calculation/validation scenarios and notification triggers.
2. **Step B (Mobile Localization, Branding & Driver Mode):** Centralize `AppStrings` (`en`/`hi`), add `English | हिंदी` AppBar toggle, lock fixed driver on `FuelEntryScreen`, update branding & About section, configure adaptive launcher icon & monochrome notification icon.
3. **Step C (Mobile Reports, Overflow Fixes, Admin Corrections & FCM UI):** Rebuild `AdminReportsScreen` (2 buttons, responsive cards, horizontal tables, 3 exports), add Admin historical edit/delete, tank capacity field, `AdminNotificationsScreen`, and FCM listeners.
4. **Step D (Full QA, Render Deploy & Signed Release APK):** Verify all 15 + 14 test checklist items, push to GitHub/Render, run migration `003` on Supabase, and build final signed `app-release.apk`.

---

## 6. External Inputs Needed Before Final Release Steps

1. **Official High-Resolution Transparent Logo:** You mentioned you will provide the original school logo image asset—please drop the high-res transparent PNG (or confirm using the existing `school_logo.jpg`) so we generate crisp adaptive Android launcher icons, monochrome notification icon, and PDF header branding.
2. **Firebase Cloud Messaging (FCM) Config:** For real push delivery when the app is backgrounded/closed, create a Firebase project for `com.anshulvidhyamandir.anshul_drive_app` and provide:
   - `google-services.json` (placed locally in `mobile/android/app/`, excluded from Git or kept as client config)
   - Firebase Admin Service Account JSON (added to `FIREBASE_SERVICE_ACCOUNT_JSON` env var on Render and `backend/.env`).
   *(We can build and test the persistent Notification Centre and full backend trigger pipeline immediately even before `google-services.json` is added, then enable live FCM push once you drop those two Firebase files.)*
