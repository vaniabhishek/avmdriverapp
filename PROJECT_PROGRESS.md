# PROJECT PROGRESS — ANSHUL - DRIVE APP

**Current Phase:** Phase 2 Backend & Database Built / Flutter App Scaffolded (Pending Supabase Credentials & Flutter SDK on PC)  
**Last Updated:** 28-11-2026  

---

## 1. Phase Status Tracker

| Phase | Name | Status | Notes |
| :- | :--- | :--- | :--- |
| **0** | Discovery & Architecture | **Approved & Completed** | All Phase 0 specs documented. |
| **1** | UI/UX & Design System | **Code Scaffolded** | Official logo saved unaltered; theme, branding widgets, and Flutter screen architecture built (`mobile/`). Pending `flutter analyze`/`flutter build apk` once Flutter SDK is installed. |
| **2** | Database & Backend Core | **Implemented & Verified** | PostgreSQL schema, migrations, seeds, Supabase Storage & local storage adapters, auth, fleet, fuel records, anomalies, audit logs, and reports built; `tsc --noEmit`, `tsc`, and all 11 Vitest tests pass (mock DB). Live Supabase DB migration pending `DATABASE_URL`. |
| **3** | Driver Mode | **Code Implemented** | Splash, 2-column vehicle grid, 9-field fuel entry (excluding Fuel Station Name), compressed receipt capture, `sqflite` offline queue, auto/manual sync, confirmation, and vehicle history written in `mobile/`. |
| **4** | Admin Mode | **Code Implemented** | Admin Login, Dashboard KPIs, Fuel Records search/filter/detail/receipt viewer, Fleet & Driver Management, Flagged Review, and Audit Logs screens written in `mobile/`. |
| **5** | Reports & Analytics | **Backend + Mobile Implemented** | Backend dashboard + 7 report endpoints + CSV/Excel-CSV/XLSX export verified; mobile Report & Export screen written. |
| **6** | Integration & QA | **In Progress (Backend Unit/API Done)** | 4 test files (11 tests) passing on backend; mobile & live Supabase E2E testing pending Supabase `.env` + Flutter/Android SDK setup. |
| **7** | Deployment & APK Release | **Pending** | [DEPLOYMENT_GUIDE.md](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/infrastructure/DEPLOYMENT_GUIDE.md) created; APK build & production deploy pending PC SDKs + Supabase credentials. |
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
2. **Supabase Connection Credentials:** Provide `DATABASE_URL` (Supabase Postgres connection string) and `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env` (never committed) when ready to run migrations against your Supabase project.
3. **PC Tooling for Android APK:** Install **Flutter SDK** + **Android Studio** on Windows to compile and run the Flutter Android app locally.
4. **Initial Seed Names (Optional):** Default seeds create `Bus 01`–`Bus 06`, `Force 01`–`Force 03`, and `Driver 01`–`Driver 09` (all editable later via Admin Mode).

---

## 4. Known Issues

- None yet (Phase 0 documentation only).
