# TEST PLAN — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Version:** 1.0  

---

## 1. Testing Strategy

Testing spans four layers:
1. **Backend Unit & API Integration Tests** (Vitest/Jest + Supertest against test PostgreSQL DB).
2. **Flutter Unit, State & Widget Tests** (Riverpod providers, Drift offline queue DAO, form validators).
3. **End-to-End Mobile + API Tests** (Android emulator & physical Android device testing, online and airplane-mode offline flows).
4. **Security & Data Integrity Verification** (Auth bypass, rate limiting, upload fuzzing, secret scanning of built APK).

---

## 2. Driver Mode Test Matrix

| ID | Test Area | Scenario & Expected Result |
| :- | :--- | :--- |
| **TM-DRV-01** | Splash Screen | Displays official logo, app name, school name, tagline; auto-navigates to dashboard cleanly without hanging offline. |
| **TM-DRV-02** | Vehicle Dashboard | Displays active vehicles from DB (initially 6 Buses + 3 Force) in 2-column grid with photos/placeholders, categories, numbers, plus distinct Admin Card. |
| **TM-DRV-03** | Vehicle Selection | Selecting a card opens Fuel Entry with vehicle pre-populated and locked; **Fuel Station Name** field does not exist anywhere. |
| **TM-DRV-04** | Driver Dropdown | Lists active drivers; auto-preselects vehicle's assigned driver; respects Admin override rule. |
| **TM-DRV-05** | Date & Time | Auto-populates today's IST date (`DD-MM-YYYY`) and current IST time; manual date edit blocked unless enabled; server timestamp preserved. |
| **TM-DRV-06** | Odometer Validation | Shows previous valid reading; rejects non-numeric or lower-than-previous reading (when strict mode on); flags unusual jump neutrally. |
| **TM-DRV-07** | Quantity & Amount | Rejects `<= 0`, empty, or invalid decimals; accepts valid decimals; formats amount in `₹`. |
| **TM-DRV-08** | Receipt Capture & Upload | Supports camera and gallery; blocks submit without photo; compresses image; shows preview, replace option, and upload progress bar. |
| **TM-DRV-09** | Duplicate Prevention | Double-tapping Submit or replaying same `clientTransactionId` never creates duplicate DB records. |
| **TM-DRV-10** | Offline Entry & Sync | Turning off network saves record as `Saved Locally` / `Pending Sync` (never `Synced Successfully`); restoring network auto-syncs cleanly to `Synced Successfully`; failed upload enters `Sync Failed` with retry. |
| **TM-DRV-11** | Driver Fuel History | Shows vehicle's prior fuel entries (date, time, odometer, litres, amount, status) read-only when permitted; hides/disables edit or delete. |

---

## 3. Admin Mode Test Matrix

| ID | Test Area | Scenario & Expected Result |
| :- | :--- | :--- |
| **TM-ADM-01** | Admin Authentication | Correct Access Key logs in and opens Admin Dashboard; wrong key shows error; show/hide toggle works. |
| **TM-ADM-02** | Dashboard | KPIs (7 cards), 4 charts, recent transactions, flagged records, vehicle summaries, and recent admin activity render cleanly on mobile widths. |
| **TM-ADM-03** | Fuel Records & Filters | Search, sort, and multi-filter (date range, vehicle, driver, amount, qty, odometer, status, flagged) return accurate paginated cards. |
| **TM-ADM-04** | Record Details & Receipt | Opens full detail view and loads protected receipt image securely via Admin session. |
| **TM-ADM-05** | Vehicle Management | Add, edit, upload vehicle photo, assign/reassign driver, activate/deactivate vehicle; updates reflect on Driver dashboard immediately on refresh. |
| **TM-ADM-06** | Driver Management | Add, edit, assign/reassign vehicle, activate/deactivate driver; updates Driver dropdown cleanly. |
| **TM-ADM-07** | Reports (1–7) | All 7 reports calculate accurate totals; Fuel Efficiency & Cost/KM suppress misleading figures and show non-full-tank disclaimers when data is insufficient. |
| **TM-ADM-08** | Report Exports | Generates valid CSV, UTF-8 BOM Excel CSV, and XLSX files; logs `REPORT_EXPORTED` in `audit_logs`. |
| **TM-ADM-09** | Anomaly Monitoring | Triggers neutral labels (`Requires Review`, `Unusual Entry`, `Odometer Validation`, `Duplicate Suspected`, `Quantity Review`); Admin can review, remark, resolve, or dismiss with audit logging. |
| **TM-ADM-10** | Audit Logs | Captures login success/failure, fuel submissions, vehicle/driver edits (with previous/new values), anomaly reviews, settings updates, and exports. |

---

## 4. Security Verification Matrix

| ID | Security Check | Verification Method & Pass Criteria |
| :- | :--- | :--- |
| **TM-SEC-01** | Unauthorized API Access | Calling any `/api/v1/reports/*`, `/api/v1/audit-logs`, `/api/v1/settings`, or Admin mutation without valid Bearer JWT returns `401 Unauthorized`. |
| **TM-SEC-02** | Revoked Session Rejection | After `POST /auth/admin/logout`, reusing the old JWT returns `401 Unauthorized`. |
| **TM-SEC-03** | Failed Login Throttling | Exceeding failed login threshold returns `429 Too Many Requests` / temporary lockout and logs `ADMIN_LOGIN_FAILED`. |
| **TM-SEC-04** | APK Secret Scan | Decompiling/inspecting release APK strings finds zero Admin Keys, DB URLs, JWT secrets, or S3 keys. |
| **TM-SEC-05** | File Upload Security | Uploading `.exe`, `.svg`, `.html`, renamed non-image bytes, or oversized files (> 5 MB) is rejected (`400`/`415`/`413`). |
| **TM-SEC-06** | Restricted Receipt Access | Direct unauthenticated fetch to storage URL or receipt endpoint fails (`401`/`403`). |
| **TM-SEC-07** | SQL Injection & Input Validation | Malformed UUIDs, SQL payloads in search/remarks, negative numbers, and extra unapproved fields (`fuelStationName`) are cleanly rejected or sanitized. |
| **TM-SEC-08** | Record Immutability | Driver endpoints cannot `PUT`/`PATCH`/`DELETE` any submitted fuel record. |
