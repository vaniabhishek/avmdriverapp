# PROJECT PROGRESS — ANSHUL - DRIVE APP

**Current Phase:** Phase 1–5 Built & Verified (Backend Live on Supabase; Android Debug APK Built)  
**Last Updated:** 28-11-2026  

---

## 1. Phase Status Tracker

| Phase | Name | Status | Notes |
| :- | :--- | :--- | :--- |
| **0** | Discovery & Architecture | **Approved & Completed** | All Phase 0 specs documented. |
| **1** | UI/UX & Design System | **Verified & Built** | Official logo saved unaltered; Android manifest/Gradle scaffolded; `flutter analyze --no-fatal-infos` passes (0 errors/warnings) and `app-debug.apk` built cleanly. |
| **2** | Database & Backend Core | **Live Verified on Supabase** | Supabase schema, 9 vehicles, 9 drivers, default settings, and initial `admin` (`SUPER_ADMIN`) user seeded and verified via live `/api/v1/health` & `/api/v1/app/bootstrap`. |
| **3** | Driver Mode | **Built in APK** | Splash, 2-column vehicle grid, 9-field fuel entry (excluding Fuel Station Name), compressed receipt capture, `sqflite` offline queue, auto/manual sync, confirmation, and vehicle history compiled into `app-debug.apk`. |
| **4** | Admin Mode | **Completed in APK** | Admin Login (with Server URL config), Dashboard KPIs + `fl_chart` charts + vehicle summaries + activity, Fuel Records filter/sort/zoomable receipt/flags/audit, Vehicle & Driver CRUD/photo upload/assignments/history, Flagged Review, Audit Logs diff view, and Settings/Key rotation compiled into `app-debug.apk`. |
| **5** | Reports & Analytics | **Completed in Backend & APK** | Backend dashboard + all 7 report endpoints + CSV/Excel-CSV/XLSX export verified; mobile Report (1–7) & Export UI compiled into `app-debug.apk`. |
| **6** | Integration & QA | **Backend & Mobile Unit/Build Verified** | Backend: 4 test files (11 tests) passed. Mobile: `flutter analyze --no-fatal-infos` (0 errors/warnings), `flutter test` passed, and phone-test `app-debug.apk` built (`http://192.168.1.16:4000/api/v1`). Live phone QA next. |
| **7** | Deployment & APK Release | **Guides Ready / Release Pending** | [DEPLOYMENT_GUIDE.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/infrastructure/DEPLOYMENT_GUIDE.md), [BACKUP_STRATEGY.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/infrastructure/BACKUP_STRATEGY.md), [INSTALLATION_GUIDE.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/INSTALLATION_GUIDE.md), [DRIVER_GUIDE.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/DRIVER_GUIDE.md), and [ADMIN_GUIDE.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/documentation/guides/ADMIN_GUIDE.md) created. Production HTTPS backend deploy & signed `--release` APK pending. |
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
