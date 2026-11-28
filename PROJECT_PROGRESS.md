# PROJECT PROGRESS — ANSHUL - DRIVE APP

**Current Phase:** Phase 7 – Production Live (Render + Supabase + Signed Release APK Built)  
**Last Updated:** 28-11-2026  

---

## 1. Phase Status Tracker

| Phase | Name | Status | Notes |
| :- | :--- | :--- | :--- |
| **0** | Discovery & Architecture | **Approved & Completed** | All Phase 0 specs documented. |
| **1** | UI/UX & Design System | **Completed** | Official logo saved unaltered; theme, branding, Android manifests & release signing configured. |
| **2** | Database & Backend Core | **Live on Render & Supabase** | Live HTTPS backend (`https://avmdriverapp.onrender.com`) verified against Supabase (`HEALTH=ok`, 9 vehicles, 9 drivers, `admin` user). |
| **3** | Driver Mode | **Completed in Release APK** | Splash, 2-column vehicle grid, 9-field fuel entry (excluding Fuel Station Name), compressed receipt capture, `sqflite` offline queue, auto/manual sync, confirmation, and vehicle history compiled into `app-release.apk`. |
| **4** | Admin Mode | **Completed in Release APK** | Admin Login, Dashboard KPIs + `fl_chart` charts + vehicle summaries + activity, Fuel Records filter/sort/zoomable receipt/flags/audit, Vehicle & Driver CRUD/photo upload/assignments/history, Flagged Review, Audit Logs diff view, and Settings/Key rotation compiled into `app-release.apk`. |
| **5** | Reports & Analytics | **Completed in Release APK** | Backend dashboard + all 7 report endpoints + CSV/Excel-CSV/XLSX export verified; mobile Report (1–7) & Export UI compiled into `app-release.apk`. |
| **6** | Integration & QA | **Verified** | Backend: 4 test files (11 tests) passed + live Render/Supabase endpoints verified. Mobile: `flutter analyze --no-fatal-infos` (0 errors/warnings), `flutter test` passed, and signed `app-release.apk` (`56.4MB`) built. |
| **7** | Deployment & APK Release | **Completed** | Signed `mobile/build/app/outputs/flutter-apk/app-release.apk` (`56.4MB`) pointing to `https://avmdriverapp.onrender.com/api/v1`, plus installation, driver, admin, deployment & backup guides delivered. |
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
