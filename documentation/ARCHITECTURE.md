# SYSTEM & SECURITY ARCHITECTURE — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Version:** 1.0  

---

## 1. High-Level System Architecture

**Anshul - Drive App** follows a strict 4-tier client-server separation:
1. **Android Client (Flutter)** — Handles Driver Mode & Admin Mode UI, camera/gallery capture, client-side image compression, offline SQLite (`drift`) persistence, and authenticated REST communication.
2. **Backend API Server (Node.js + TypeScript + Express)** — Centralizes all business logic, validation, authentication/authorization, anomaly evaluation, audit logging, report generation, and storage orchestration.
3. **Relational Database (PostgreSQL)** — Single source of truth for fleet, drivers, fuel transactions, anomaly flags, admin users/sessions, settings, and immutable audit logs.
4. **Private Object Storage (S3-Compatible / Managed Cloud Bucket)** — Stores receipt photos and vehicle photos in a private bucket accessed only via backend-authenticated endpoints or short-lived signed URLs.

> **Architectural Invariant:** The Flutter Android application **never** connects directly to PostgreSQL or cloud storage credentials. Every read, write, and file access passes through the Backend API.

```mermaid
flowchart TB
    subgraph Android["Android Device (Anshul - Drive App APK)"]
        UI["Flutter UI (Driver Mode + Admin Mode)"]
        State["Riverpod State & Sync Engine"]
        LocalDB["SQLite (Drift) - Offline Queue & Directory Cache"]
        SecureStore["Android Keystore (flutter_secure_storage) - Admin Session Token"]
        UI --> State
        State --> LocalDB
        State --> SecureStore
    end

    subgraph Cloud["Backend & Data Layer (HTTPS / TLS)"]
        API["Node.js + TypeScript + Express REST API"]
        Auth["Auth & RBAC Middleware (JWT + Session Store + Rate Limit)"]
        Domain["Domain Services (Fuel, Anomaly, Fleet, Reports, Audit)"]
        DB[("PostgreSQL 16 (Normalized Schema)")]
        Storage[("Private Object Storage (S3 / R2 / MinIO)")]
        API --> Auth --> Domain
        Domain --> DB
        Domain --> Storage
    end

    State -- "REST JSON + Multipart / Signed Upload (HTTPS)" --> API
    FutureCMS["Future Web CMS (Out of MVP Scope)"] -. "Same REST API (/api/v1)" .-> API
```

---

## 2. Technology Stack & Decision Rationale

| Layer | Selection | Why This Choice Fits MVP & Future Web CMS |
| :--- | :--- | :--- |
| **Mobile App** | **Flutter (Dart)** | Mandated Android-first stack; fast native-like UI, strong camera/image compression plugins, mature SQLite (`drift`) offline support, single APK build pipeline. |
| **Mobile State** | **Riverpod (`flutter_riverpod`)** | Compile-safe dependency injection, clean separation of async API/sync state from UI widgets, easy unit testing without widget tree boilerplate. |
| **Offline Storage** | **Drift (SQLite) + Local App Storage** | Type-safe relational local queue for unsynced fuel records, cached vehicles/drivers, and local compressed receipt file references. |
| **Backend Runtime** | **Node.js (LTS) + TypeScript** | Shared JSON mental model, strong typing across DTOs/validators, fast development, lightweight container deployment. |
| **Backend Framework** | **Express.js (Modular Layered)** | Avoids unnecessary boilerplate/overengineering vs heavier frameworks while enforcing strict `routes -> validators -> controllers -> services -> repositories` separation so a future Web CMS reuses 100% of business services. |
| **Validation** | **Zod** | Single declarative schema for request body/query/params validation and inferred TypeScript types. |
| **Database** | **PostgreSQL 16 + `pg` + SQL Migrations** | Strong ACID transactions, `TIMESTAMPTZ`, `NUMERIC(10,2)` precision for currency/litres, JSONB for audit diffs, partial indexes, and explicit SQL migration files (`node-pg-migrate` or versioned SQL runner). |
| **File Storage** | **S3-Compatible Private Bucket** (abstracted via `StorageProvider`) | Decouples file persistence from app server filesystem; supports AWS S3 / Cloudflare R2 / MinIO in production and local filesystem adapter in dev. |
| **Charts (Mobile)** | **`fl_chart`** | Lightweight, customizable Flutter charting for bar/line/pie visualizations on Admin Dashboard. |
| **Exports** | **Server-generated CSV / UTF-8 BOM CSV / XLSX (`exceljs`)** | Keeps export formatting, filtering, and audit logging authoritative on the backend; mobile downloads and shares/saves the generated file. |

---

## 3. Flutter Mobile Architecture

The Flutter application uses a **feature-first clean modular architecture** so Driver Mode and Admin Mode share core branding/networking components without tangling business logic.

```text
mobile/lib/
├── main.dart
├── app.dart                          # MaterialApp, Theme, Router configuration
├── core/
│   ├── config/                       # Env config (API base URL via --dart-define), constants
│   ├── constants/                    # School colors, typography, asset paths
│   ├── network/                      # Dio client, auth interceptor, error mapper, connectivity listener
│   ├── storage/
│   │   ├── local_db/                 # Drift database, DAOs (offline_queue, cached_vehicles, cached_drivers)
│   │   └── secure_storage.dart       # flutter_secure_storage wrapper (Admin JWT/session only)
│   ├── services/                     # Image compression service, IST date/time formatter, sync manager
│   └── widgets/                      # Reusable school header, logo widget, primary buttons, status badges
├── features/
│   ├── splash/                       # Splash screen + startup bootstrap
│   ├── dashboard/                    # Vehicle grid (Driver home) + Admin Card + Pending Sync indicator
│   ├── driver_fuel/
│   │   ├── data/                     # Repositories (online + offline queue fallback)
│   │   ├── domain/                   # FuelEntryDraft, SyncStatus enum, validation rules
│   │   └── presentation/             # FuelEntryScreen, ReceiptCaptureWidget, ConfirmationScreen, HistoryScreen, OfflineQueueScreen
│   └── admin/
│       ├── auth/                     # AdminLoginScreen, session provider
│       ├── dashboard/                # KPI cards, charts, summaries
│       ├── fuel_records/             # Search/filter list, detail view, receipt viewer
│       ├── vehicles/                 # Vehicle list, add/edit form, photo upload, driver assignment
│       ├── drivers/                  # Driver list, add/edit form, vehicle assignment
│       ├── anomalies/                # Flagged list, review/resolve/dismiss modal
│       ├── reports/                  # 7 report views + CSV/XLSX export trigger
│       ├── audit_logs/               # Filterable audit log viewer
│       └── settings/                 # Thresholds, driver selection rules, history visibility
```

### Offline Sync Engine Flow (Flutter)
1. **Connectivity Check & Submission:**
   - When the driver taps **Submit**, the app first saves the draft + compressed receipt path into `local_fuel_queue` with status `SAVED_LOCALLY` and a generated UUID `client_transaction_id`.
   - If online, it transitions the local row to `PENDING_SYNC`, uploads the compressed receipt (`POST /api/v1/fuel-records/receipt` or multipart/presigned flow), then submits the fuel record (`POST /api/v1/fuel-records`) with `client_transaction_id`.
   - On HTTP 200/201, the local row updates to `SYNCED_SUCCESSFULLY` (storing server `record_id`) and triggers confirmation.
   - If offline, the app keeps the record in `PENDING_SYNC` (displayed clearly as **Saved Locally / Pending Sync**—never **Synced Successfully**) and shows the Confirmation Screen with its offline sync badge.
   - If an upload/API error occurs (e.g., timeout, 5xx), the row transitions to `SYNC_FAILED` with the error message and retry count; validation errors (4xx) are surfaced to the user/admin queue without silent loss.
2. **Auto-Sync Listener:**
   - `connectivity_plus` + app lifecycle resume listener triggers `SyncManager.syncPending()` sequentially in FIFO order whenever connectivity returns, protected by an in-memory mutex to prevent concurrent duplicate sync runs.

---

## 4. Backend Architecture (Node.js + TypeScript + Express)

The backend uses a **modular layered architecture** ready to serve both the Android APK and a future Web CMS:

```text
backend/src/
├── server.ts                         # HTTP server startup & graceful shutdown
├── app.ts                            # Express middleware pipeline (helmet, cors, json, rate-limit, routes, error handler)
├── config/                           # Validated env config (Zod-checked on boot)
├── db/                               # PostgreSQL pool, transaction helper (withTransaction), migration/seed utilities
├── middleware/
│   ├── auth.middleware.ts            # Verifies Admin JWT + active revocable session in admin_sessions
│   ├── driverAccess.middleware.ts    # App client header/device/rate protection for Driver Mode endpoints
│   ├── validate.middleware.ts        # Zod schema validator for body/query/params
│   ├── upload.middleware.ts          # Multer memory/temp handler with strict MIME & byte limits
│   ├── rateLimit.middleware.ts       # Auth throttling & API rate limits
│   └── error.middleware.ts           # Standardized JSON error envelope
├── modules/
│   ├── auth/                         # Admin login, logout, session check
│   ├── vehicles/                     # Vehicle CRUD, photo upload, driver assignment
│   ├── drivers/                      # Driver CRUD, assignment
│   ├── fuel-records/                 # Create, sync batch, list, detail, receipt upload, vehicle history
│   ├── anomalies/                    # Rule engine (runs inside fuel-record transaction) + review/resolve/dismiss
│   ├── reports/                      # Dashboard KPIs, 7 reports, CSV/XLSX exporter
│   ├── audit-logs/                   # Append-only audit writer & admin log query API
│   └── settings/                     # Application settings read/update
└── shared/
    ├── storage/                      # StorageProvider interface + S3StorageProvider + LocalDevStorageProvider
    ├── utils/                        # IST date helpers, CSV/XLSX builders, crypto/hash utils
    └── types/                        # Standardized API response & error types
```

### Key Backend Design Guarantees
- **Atomic Fuel Submission:** Creating a fuel record wraps DB insertion, attachment linking, odometer distance calculation, anomaly rule evaluation (`anomaly_flags`), and `audit_logs` insertion inside a single PostgreSQL transaction (`BEGIN ... COMMIT`).
- **Idempotency:** `fuel_records.client_transaction_id` has a `UNIQUE` constraint. Re-sending the same `client_transaction_id` returns the existing record cleanly (`200 OK` with `idempotentReplay: true`) rather than inserting duplicates.
- **Immutable Financial Ledger:** Submitted fuel records cannot be hard-deleted or silently overwritten. Corrections (if permitted to Admins) must create explicit audit entries capturing `previous_values` and `new_values`.

---

## 5. Security Architecture

### 5.1 Credential & Secret Management
- **Zero Secrets in APK:** No DB credentials, S3 keys, JWT secrets, or Admin Access Keys ever exist in Dart code, `.env` bundled assets, or APK resources.
- **Admin Key Verification:** Admin Access Keys are stored hashed in PostgreSQL `admin_users.access_key_hash` using **Argon2id** (or bcrypt cost >= 12).
- **Environment Configuration:** Backend secrets (`DATABASE_URL`, `JWT_SECRET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `BOOTSTRAP_ADMIN_KEY` for initial seed only) live strictly in server environment variables.

### 5.2 Authentication, Sessions & Throttling
- **Admin Login Flow:**
  1. Client sends `accessKey` (and optional `username`/device metadata) over HTTPS to `POST /api/v1/auth/admin/login`.
  2. Rate limiter restricts IP attempts (e.g., max 5 failed attempts per 15 minutes per IP + account lockout cooldown).
  3. Backend verifies hash, inserts a row in `admin_sessions` with `jti` (UUID), expiry (e.g., 12 hours), and device info, and returns a signed JWT (`HS256`/`RS256` containing `sub`, `jti`, `role`).
  4. Client stores the JWT in `flutter_secure_storage` (backed by Android Keystore).
  5. Every Admin endpoint verifies both JWT signature and that `admin_sessions.revoked_at IS NULL` and `expires_at > NOW()`.
  6. Logout (`POST /api/v1/auth/admin/logout`) revokes the `jti` immediately in `admin_sessions`.
- **Driver Mode Boundary:** Driver Mode operates without an individual password login (per school UX flow: Splash -> Vehicle Grid -> Fuel Entry), so driver endpoints are strictly scoped:
  - Drivers can ONLY read active vehicle/driver directory, permitted vehicle history (read-only), and submit new fuel records/receipts.
  - Drivers CANNOT read Admin KPIs, other reports, full audit logs, settings, or modify/delete submitted fuel records.
  - Driver endpoints are protected by rate limiting, strict schema validation, idempotency keys, and optional `X-App-Client` / app-version headers.

### 5.3 Secure File Upload & Restricted Access
- **Upload Validation:** Verify actual file magic bytes (JPEG/PNG/WEBP), not just filename extension; enforce max size (e.g., 5 MB raw upload ceiling, compressed to `< 500 KB` on client); strip EXIF GPS/metadata if appropriate or re-encode safe image; generate random UUID object keys (never user-supplied filenames).
- **Restricted File Access:** Storage bucket has **all public access disabled**.
  - Receipt images are fetched ONLY by authenticated Admins via `GET /api/v1/fuel-records/:id/receipt` (which streams from private storage or issues a 60-second pre-signed URL after verifying Admin session).
  - Vehicle photos are served through a controlled backend image endpoint (`GET /api/v1/vehicles/:id/photo`) with cache headers so vehicle cards load cleanly without exposing raw bucket credentials.

### 5.4 Input Validation, Transport & Data Integrity
- **HTTPS Everywhere:** Production APK enforces HTTPS (`usesCleartextTraffic="false"` in release `AndroidManifest.xml`), allowing HTTP only in explicit local-dev flavor.
- **SQL Injection Prevention:** 100% parameterized queries (`$1, $2, ...`) via `pg`.
- **Audit Trail:** Every login success/failure, fuel submission, anomaly review, vehicle/driver edit, setting update, and export is written to `audit_logs`.

---

## 6. Project Directory Structure

```text
anshul-drive-app/
├── README.md
├── PROJECT_PROGRESS.md
├── mobile/                           # Flutter Android Application
│   ├── android/
│   ├── assets/
│   │   ├── images/                   # Official school logo + vehicle placeholder
│   │   └── icons/
│   ├── lib/
│   ├── test/
│   └── pubspec.yaml
├── backend/                          # Node.js + TypeScript + Express API
│   ├── src/
│   ├── tests/
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
├── database/
│   ├── schema/                       # Reference DDL snapshot
│   ├── migrations/                   # Ordered SQL migration scripts (001_..., 002_...)
│   └── seed/                         # Initial 6 buses, 3 force vehicles, 9 drivers, default settings
├── documentation/
│   ├── PROJECT_BRIEF.md
│   ├── REQUIREMENTS.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_SPECIFICATION.md
│   ├── UI_UX_GUIDELINES.md
│   ├── DEVELOPMENT_ROADMAP.md
│   ├── TEST_PLAN.md
│   └── guides/                       # Phase 7: Installation, Driver Guide, Admin Guide
└── infrastructure/
    ├── docker-compose.yml            # Local PostgreSQL + MinIO (S3) + Backend API
    ├── Dockerfile
    └── backup/                       # pg_dump / S3 backup scripts & strategy
```

---

## 7. Risks & Assumptions

### 7.1 Assumptions
1. **Official School Logo Asset:** The user will provide the high-resolution official Anshul Vidhya Mandir logo file (PNG/SVG) before Phase 1/3 mobile UI asset integration (not yet present in the workspace).
2. **Android Device Capabilities:** School drivers have Android 8.0+ smartphones with working cameras and local storage.
3. **Time Zone:** All school operations occur in Indian Standard Time (`Asia/Kolkata`, UTC+05:30).
4. **Driver Entry Identity:** Drivers select their name from the active driver dropdown (preselected if assigned to the vehicle) rather than signing in with individual passwords, keeping entry within 30–60 seconds.
5. **Single vs. Multiple Admins:** MVP supports one or more `admin_users` entries; the Admin Login screen defaults to an Access Key prompt (easily expandable to username + key if multiple admins are added).

### 7.2 Key Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Offline Sync Conflicts / Duplicate Submissions** | Duplicate fuel expenses or out-of-order odometer validation when offline entries sync late. | Enforce `client_transaction_id` UUID uniqueness; compare odometer against chronological `captured_at` neighbors rather than blindly failing late-arriving offline syncs, flagging out-of-order readings for neutral Admin review (`Odometer Validation`). |
| **Partial Refills Skewing Fuel Efficiency** | Misleading km/L numbers if drivers top up partially instead of full-tank. | Explicitly compute efficiency only when consecutive valid entries meet minimum data rules, and display clear non-full-tank limitation banners on Report 5 & Report 6. |
| **Weak Connectivity at Fuel Pumps** | Receipt upload times out during submission. | Client compresses image to `< 500 KB` first, persists record + receipt locally before attempting upload, and supports automatic + manual background retry. |
| **Shared/Lost Device Admin Session** | Driver or unauthorized person accesses Admin Mode if Admin forgets to log out. | Short-lived Admin JWT/session timeout (configurable, e.g., 2–12 hours), explicit Logout button on Admin Dashboard, and immediate server-side session revocation. |
| **Large Receipt Storage Growth** | Cloud storage cost or slow Admin receipt loading. | Mandatory client-side resize/compression (`~300–500 KB` JPEG), server-side max size cap, and lazy loading thumbnails/full views. |
