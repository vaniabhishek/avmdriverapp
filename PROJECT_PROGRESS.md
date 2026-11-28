# PROJECT PROGRESS — ANSHUL - DRIVE APP

**Current Phase:** V2 Upgrade Complete (Full-Tank Reports, PDF/XLSX/CSV, Bilingual EN/हिंदी, Notifications & Official Branding)  
**Last Updated:** 28-11-2026  

---

## 1. Phase Status Tracker

| Phase | Name | Status | Notes |
| :- | :--- | :--- | :--- |
| **0** | Discovery & Architecture | **Approved & Completed** | Phase 0 + V2 Upgrade Plan ([UPGRADE_PLAN_V2.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/UPGRADE_PLAN_V2.md)) documented. |
| **1** | UI/UX & Design System | **Completed** | Official school logo applied across adaptive Android launcher icons, splash, headers, PDF exports, monochrome notification icon, and About Application section. |
| **2** | Database & Backend Core | **Migrated & Verified** | Applied `003_v2_calculations_and_notifications.sql` to Supabase; centralized `FuelCalculationService`, historical chain recalculation, `pdfkit` (Noto Sans + Devanagari), `exceljs`, and `firebase-admin` notification service built and verified (`tsc`, 5 test files / 17 Vitest tests passed). |
| **3** | Driver Mode | **Completed in Release APK** | Fixed assigned driver lock (no driver exchange), full-tank-to-full-tank mileage/KM preview, `EN | हिंदी` AppBar toggle, offline sync queue, and confirmation screen compiled into `app-release.apk`. |
| **4** | Admin Mode | **Completed in Release APK** | Redesigned Reports (Bus-wise & Monthly), Admin Notification Centre + bell badge + FCM service, historical add/edit/cancel with chain recalculation, vehicle tank capacity, and bilingual UI compiled into `app-release.apk`. |
| **5** | Reports & Analytics | **Completed** | Bus-wise (9 columns + 5 weighted summary cards) and Monthly (all vehicles, `0` when empty, Grand Totals) with PDF, numeric Excel (`.xlsx`), and UTF-8 BOM CSV exports in English & Hindi. |
| **6** | Integration & QA | **Verified** | Backend: 5 test files / 17 tests passed. Mobile: `flutter analyze --no-fatal-infos` (0 errors/warnings), 3/3 `flutter test` passed, signed `app-release.apk` (`58.1MB`) built. |
| **7** | Deployment & APK Release | **Completed** | Signed `mobile/build/app/outputs/flutter-apk/app-release.apk` (`58.1MB`) targeting `https://avmdriverapp.onrender.com/api/v1`. |
| **3** | Driver Mode | Pending | Depends on Phases 1 & 2. |
| **4** | Admin Mode | Pending | Depends on Phases 1 & 2. |
| **5** | Reports & Analytics | Pending | Depends on Phase 4. |
| **6** | Integration & QA | Pending | Depends on Phases 3–5. |
| **7** | Deployment & APK Release | Pending | Depends on Phase 6. |

---

## 2. Technical Decisions Log

| Date | Decision | Rationale |
| :--- | :--- | :--- |
| 28-11-2026 | **Node.js + TypeScript + Express (Modular Layered)** over NestJS | Keeps MVP lightweight without overengineering while enforcing strict `routes -> validators -> controllers -> services -> repositories` separation for future Web CMS reuse. |
| 28-11-2026 | **PostgreSQL 16 + Versioned SQL Migrations** | Gives full control over `NUMERIC` precision, partial indexes, `TIMESTAMPTZ`, `JSONB` audit diffs, and transactional anomaly checks. |
| 28-11-2026 | **Flutter + Riverpod + Drift (SQLite)** | Reliable offline queue persistence (`Saved Locally`, `Pending Sync`, `Synced Successfully`, `Sync Failed`), compile-safe DI, and clean separation of UI from sync logic. |
| 28-11-2026 | **Avoid Circular FKs on `vehicles` & `drivers`** | `vehicles.assigned_driver_id` references `drivers(id)` plus `vehicle_driver_assignments` history table avoids circular constraint deadlock during seeding/updates. |
| 28-11-2026 | **Idempotency via `client_transaction_id` UUID** | Prevents duplicate fuel records from double-taps or flaky mobile network retries during offline synchronization. |
| 28-11-2026 | **Private Object Storage + Backend Proxy/Signed Access** | Ensures fuel receipts and vehicle photos are never publicly guessable and no storage credentials ever touch the APK. |
| 28-11-2026 | **Node `crypto.scrypt` for Admin Key Hashing** | Avoids native C++ build-tool compilation issues on Windows while providing strong salted memory-hard hashing. |
| 28-11-2026 | **`sqflite` over `drift` in Flutter Offline Queue** | Eliminates `build_runner` code-generation steps so the Flutter project compiles immediately once Flutter SDK is installed. |

---

## 3. Open Items & Pending Inputs

1. **Official School Logo Asset:** **Resolved** — Saved unaltered at `mobile/assets/images/school_logo.jpg`.
2. **Supabase Connection Credentials:** **Resolved** — `backend/.env` configured and verified against Supabase (`xafbwrrevqbgfgdyxayj`); `admin` (`SUPER_ADMIN`) seeded in `admin_users`. *(Optional: clear `BOOTSTRAP_ADMIN_KEY` from `.env` now that bootstrap is complete.)*
3. **PC Tooling for Android APK:** **Resolved** — Flutter `3.50.1` (`C:\flutter_windows_3.50.1-stable\flutter\bin\flutter.bat`), Android Studio JDK (`C:\Program Files\Android\Android Studio\jbr`), Android NDK `28.2.13676358`, and CMake `3.22.1` configured; `app-debug.apk` built cleanly.
4. **Initial Seed Names (Optional):** Default seeds create `Bus 01`–`Bus 06`, `Force 01`–`Force 03`, and `Driver 01`–`Driver 09` (all editable later via Admin Mode).

---

## 4. Known Issues

- None yet (Phase 0 documentation only).
