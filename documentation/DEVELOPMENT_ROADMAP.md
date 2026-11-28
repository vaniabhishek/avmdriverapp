# DEVELOPMENT ROADMAP & PHASE CHECKLIST — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Version:** 1.0  

---

## 1. Phase-by-Phase Execution Plan

### Phase 0 – Discovery & Architecture *(Current Phase)*
- **Objective:** Align on requirements, database schema, API contracts, security model, UI/UX plan, and test plan before writing production application code.
- **Deliverables:** `PROJECT_BRIEF.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `API_SPECIFICATION.md`, `UI_UX_GUIDELINES.md`, `DEVELOPMENT_ROADMAP.md`, `TEST_PLAN.md`, `PROJECT_PROGRESS.md`, `README.md`.
- **Gate:** Explicit user/stakeholder approval of Phase 0 scope and architecture.

### Phase 1 – UI/UX & Design System Foundation
- **Objective:** Initialize the Flutter monorepo app (`mobile/`), configure official Anshul Vidhya Mandir branding/theme, reusable components, and interactive prototype/layout skeletons for Driver & Admin screens.
- **Deliverables:** Theme tokens (`#31358E`, `#E8C914`, `#FFFFFF`, `#F3F4F6`, `#1F2937`), reusable widgets, Splash/Dashboard/Fuel Form/Admin Login/Admin Dashboard UI shells, asset integration (pending official logo file).

### Phase 2 – Database & Backend Core
- **Objective:** Stand up PostgreSQL schema, migrations, seed data (6 Buses, 3 Force, 9 Drivers), Node.js + TypeScript + Express API, private file storage provider, authentication, anomaly engine, and audit logger.
- **Deliverables:** `database/migrations/`, `database/seed/`, `backend/` REST API endpoints, JWT + `admin_sessions` auth, rate limiting, receipt/vehicle upload pipeline, automated backend API integration tests.

### Phase 3 – Driver Mode Implementation
- **Objective:** Connect Flutter Driver Mode to live backend APIs and local Drift SQLite offline queue.
- **Deliverables:** Dynamic vehicle grid, locked vehicle fuel form (strictly 9 fields, zero Fuel Station Name), driver dropdown with preselection, IST auto date/time, odometer validation, camera/gallery receipt compression & upload, confirmation screen, offline queue (`Saved Locally`, `Pending Sync`, `Synced Successfully`, `Sync Failed`), auto/manual sync, and Driver Fuel History.

### Phase 4 – Admin Mode Implementation
- **Objective:** Implement authenticated Mobile Admin suite inside the same Android APK.
- **Deliverables:** Admin Login (`flutter_secure_storage`, throttled backend auth), Admin Dashboard KPIs & charts, Fuel Records search/filter/detail/receipt viewer, Vehicle Management + photo upload, Driver Management + assignment, Flagged Records neutral review workflow, Audit Logs viewer, and Settings screen.

### Phase 5 – Reports, Analytics & Exports
- **Objective:** Build all 7 analytical reports and server-backed CSV / Excel-CSV / XLSX exports.
- **Deliverables:** Vehicle Expense, Monthly Expense, Vehicle Consumption, Driver Records, Fuel Efficiency (with data-sufficiency & non-full-tank disclaimers), Cost per KM, Anomaly Report, and mobile file download/share flow + export audit logging.

### Phase 6 – Integration, Security & QA Testing
- **Objective:** Execute full end-to-end verification across Driver Mode, Admin Mode, Offline/Sync edge cases, and Security controls.
- **Deliverables:** Completed `TEST_PLAN.md` execution report, fixed defects, verified offline/duplicate/rate-limit/upload protections.

### Phase 7 – Production Deployment & APK Release
- **Objective:** Deploy backend, PostgreSQL, and private storage; build signed release internal APK; deliver operational documentation.
- **Deliverables:** Production infrastructure configs (`infrastructure/`), signed `app-release.apk`, Installation Guide, Driver User Guide, Admin User Guide, and Backup/Restore Strategy.

---

## 2. Master Phase-Wise Checklist

- [x] **Phase 0:** Discovery, Architecture, DB Schema, API Spec, UI/UX Plan, Roadmap & Test Plan documented.
- [ ] **Approval Gate:** User confirms Phase 0 deliverables & provides official school logo asset.
- [ ] **Phase 1:** Flutter project scaffolded + Brand Design System + Core UI layouts verified.
- [ ] **Phase 2:** PostgreSQL migrations + initial seed + Express TypeScript API + Auth + Storage + Audit Logs verified.
- [ ] **Phase 3:** Driver Mode end-to-end + Offline SQLite Queue + Idempotent Sync verified.
- [ ] **Phase 4:** Admin Mode (Login, Dashboard, Fuel Records, Vehicles, Drivers, Anomalies, Audit Logs, Settings) verified.
- [ ] **Phase 5:** All 7 Reports + CSV/XLSX Exports verified.
- [ ] **Phase 6:** Full QA, Offline/Sync stress tests & Security audit passed.
- [ ] **Phase 7:** Production deployment + Internal Android APK + User/Admin/Backup guides delivered.
