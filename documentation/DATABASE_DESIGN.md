# DATABASE DESIGN — ANSHUL - DRIVE APP

**Document Status:** Phase 0 – Discovery & Architecture (Pending Approval)  
**Database Engine:** PostgreSQL 16  
**Version:** 1.0  

---

## 1. Design Principles

1. **Normalized Relational Schema (3NF):** Zero duplicated vehicle/driver strings inside transaction rows; references enforced via foreign keys.
2. **Scalable Fleet Model:** Initial fleet (6 School Buses, 3 Force Vehicles, 9 Drivers) is seeded via data migrations, never hardcoded in schema constraints or application enums that prevent expansion.
3. **Financial & Timestamp Precision:**
   - Fuel litres: `NUMERIC(10, 2)` (`> 0`).
   - Fuel amount (`₹`): `NUMERIC(12, 2)` (`> 0`).
   - Odometer: `INTEGER` (`>= 0`).
   - Timestamps: `TIMESTAMPTZ` stored in UTC; displayed in `Asia/Kolkata` (IST). Both client `captured_at` and server `created_at` are preserved for offline sync auditing.
4. **No Circular Foreign Keys:** `vehicles.assigned_driver_id` references `drivers(id)` (`ON DELETE RESTRICT`); `drivers` holds no reverse FK to `vehicles`, while `vehicle_driver_assignments` records historical assignments.
5. **Immutable Audit & Soft Deletes:** Operational records use `is_active` / `status` instead of destructive hard deletes; `audit_logs` is append-only.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    drivers ||--o| vehicles : "assigned_to"
    vehicles ||--o{ vehicle_driver_assignments : "assignment_history"
    drivers ||--o{ vehicle_driver_assignments : "assignment_history"
    vehicles ||--o{ fuel_records : "receives"
    drivers ||--o{ fuel_records : "submits"
    fuel_records ||--o{ fuel_record_attachments : "has_receipt"
    fuel_records ||--o{ anomaly_flags : "triggers"
    admin_users ||--o{ admin_sessions : "owns"
    admin_users ||--o{ anomaly_flags : "reviews"
    admin_users ||--o{ audit_logs : "performs"
    admin_users ||--o{ application_settings : "updates"

    vehicles {
        uuid id PK
        varchar vehicle_code UK
        varchar vehicle_name
        varchar vehicle_number UK
        varchar vehicle_category
        varchar fuel_type
        text photo_storage_key
        uuid assigned_driver_id FK
        varchar status
        integer display_order
        timestamptz created_at
        timestamptz updated_at
    }

    drivers {
        uuid id PK
        varchar driver_code UK
        varchar full_name
        varchar mobile_number UK
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }

    vehicle_driver_assignments {
        uuid id PK
        uuid vehicle_id FK
        uuid driver_id FK
        uuid assigned_by FK
        timestamptz assigned_at
        timestamptz unassigned_at
    }

    fuel_records {
        uuid id PK
        varchar transaction_code UK
        uuid client_transaction_id UK
        uuid vehicle_id FK
        uuid driver_id FK
        date fuel_date_ist
        time fuel_time_ist
        timestamptz captured_at
        integer odometer_km
        integer previous_odometer_km
        integer distance_travelled_km
        numeric fuel_quantity_litres
        numeric fuel_amount_inr
        text remarks
        varchar submission_source
        varchar record_status
        boolean is_flagged
        timestamptz synced_at
        timestamptz created_at
        timestamptz updated_at
    }

    fuel_record_attachments {
        uuid id PK
        uuid fuel_record_id FK
        varchar attachment_type
        text storage_key UK
        varchar mime_type
        integer file_size_bytes
        varchar sha256_checksum
        timestamptz uploaded_at
        timestamptz created_at
    }

    anomaly_flags {
        uuid id PK
        uuid fuel_record_id FK
        varchar rule_code
        varchar display_label
        text description
        varchar resolution_status
        uuid reviewed_by FK
        text review_remarks
        timestamptz reviewed_at
        timestamptz created_at
    }

    admin_users {
        uuid id PK
        varchar username UK
        varchar display_name
        text access_key_hash
        varchar role
        boolean is_active
        integer failed_login_attempts
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }

    admin_sessions {
        uuid id PK
        uuid admin_user_id FK
        uuid token_jti UK
        varchar device_info
        inet ip_address
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    audit_logs {
        bigserial id PK
        varchar actor_type
        uuid actor_id
        varchar actor_label
        varchar action
        varchar entity_type
        varchar entity_id
        jsonb previous_values
        jsonb new_values
        inet ip_address
        text user_agent
        timestamptz created_at
    }

    application_settings {
        varchar setting_key PK
        jsonb setting_value
        text description
        uuid updated_by FK
        timestamptz updated_at
    }
```

---

## 3. Table Definitions & Validation Rules

### 3.1 `drivers`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Internal surrogate key |
| `driver_code` | `VARCHAR(20)` | `NOT NULL UNIQUE` | e.g., `DRV-001` |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | Display name in dropdown & reports |
| `mobile_number` | `VARCHAR(15)` | `UNIQUE` | Validated Indian 10-digit / E.164 format |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE'))` | Soft activation toggle |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.2 `vehicles`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `vehicle_code` | `VARCHAR(20)` | `NOT NULL UNIQUE` | e.g., `VEH-001` |
| `vehicle_name` | `VARCHAR(80)` | `NOT NULL` | e.g., `Bus 01`, `Force 01` |
| `vehicle_number` | `VARCHAR(30)` | `UNIQUE` | Registration plate (nullable until updated by Admin) |
| `vehicle_category` | `VARCHAR(40)` | `NOT NULL` | e.g., `School Bus`, `Force Vehicle` (extensible) |
| `fuel_type` | `VARCHAR(20)` | `NOT NULL DEFAULT 'DIESEL' CHECK (fuel_type IN ('DIESEL','PETROL','CNG','ELECTRIC'))` | |
| `photo_storage_key` | `TEXT` | `NULL` | Object key in private bucket; null renders default placeholder |
| `assigned_driver_id` | `UUID` | `NULL REFERENCES drivers(id) ON DELETE SET NULL` | Current primary driver |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE'))` | |
| `display_order` | `INTEGER` | `NOT NULL DEFAULT 100` | Controls card order on dashboard |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.3 `vehicle_driver_assignments`
Tracks historical assignments whenever a driver is assigned or reassigned to a vehicle.
- Columns: `id (UUID PK)`, `vehicle_id (UUID FK -> vehicles.id)`, `driver_id (UUID FK -> drivers.id)`, `assigned_by (UUID FK -> admin_users.id)`, `assigned_at (TIMESTAMPTZ NOT NULL DEFAULT NOW())`, `unassigned_at (TIMESTAMPTZ NULL)`.
- Partial unique index: `CREATE UNIQUE INDEX uq_active_vehicle_assignment ON vehicle_driver_assignments(vehicle_id) WHERE unassigned_at IS NULL;`

### 3.4 `fuel_records`
Notice: **No `fuel_station_name` column exists**, per project mandate.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `transaction_code` | `VARCHAR(30)` | `NOT NULL UNIQUE` | Human-readable ID e.g., `AVM-20261128-0001` |
| `client_transaction_id` | `UUID` | `NOT NULL UNIQUE` | Idempotency key generated by Flutter app |
| `vehicle_id` | `UUID` | `NOT NULL REFERENCES vehicles(id)` | Locked vehicle for entry |
| `driver_id` | `UUID` | `NOT NULL REFERENCES drivers(id)` | Selected driver |
| `fuel_date_ist` | `DATE` | `NOT NULL` | IST calendar date |
| `fuel_time_ist` | `TIME` | `NOT NULL` | IST time of entry |
| `captured_at` | `TIMESTAMPTZ` | `NOT NULL` | Actual client capture timestamp (preserved for offline) |
| `odometer_km` | `INTEGER` | `NOT NULL CHECK (odometer_km >= 0)` | Current odometer reading |
| `previous_odometer_km` | `INTEGER` | `NULL CHECK (previous_odometer_km >= 0)` | Latest prior valid reading at evaluation time |
| `distance_travelled_km` | `INTEGER` | `NULL` | `odometer_km - previous_odometer_km` when valid (`>= 0`) |
| `fuel_quantity_litres` | `NUMERIC(10,2)` | `NOT NULL CHECK (fuel_quantity_litres > 0)` | |
| `fuel_amount_inr` | `NUMERIC(12,2)` | `NOT NULL CHECK (fuel_amount_inr > 0)` | |
| `remarks` | `TEXT` | `NULL` | Optional driver remarks |
| `submission_source` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ONLINE' CHECK (submission_source IN ('ONLINE','OFFLINE_SYNC'))` | Distinguishes live vs synced entries |
| `record_status` | `VARCHAR(25)` | `NOT NULL DEFAULT 'SUBMITTED' CHECK (record_status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','CANCELLED'))` | Lifecycle status |
| `is_flagged` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | True if >= 1 open anomaly flag exists |
| `synced_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Server receipt time |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Immutable audit creation time |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.5 `fuel_record_attachments`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `fuel_record_id` | `UUID` | `NOT NULL REFERENCES fuel_records(id) ON DELETE CASCADE` | |
| `attachment_type` | `VARCHAR(30)` | `NOT NULL DEFAULT 'RECEIPT' CHECK (attachment_type IN ('RECEIPT'))` | |
| `storage_key` | `TEXT` | `NOT NULL UNIQUE` | Private bucket key (`receipts/YYYY/MM/<uuid>.jpg`) |
| `mime_type` | `VARCHAR(50)` | `NOT NULL` | `image/jpeg`, `image/png`, `image/webp` |
| `file_size_bytes` | `INTEGER` | `NOT NULL CHECK (file_size_bytes > 0)` | |
| `sha256_checksum` | `VARCHAR(64)` | `NOT NULL` | Integrity verification |
| `uploaded_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.6 `anomaly_flags`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `fuel_record_id` | `UUID` | `NOT NULL REFERENCES fuel_records(id)` | |
| `rule_code` | `VARCHAR(50)` | `NOT NULL` | `LOWER_ODOMETER`, `ODOMETER_JUMP`, `DUPLICATE_SUSPECTED`, `HIGH_QUANTITY`, `HIGH_AMOUNT`, `HIGH_FREQUENCY`, `UNUSUAL_COST_PER_KM`, `MISSING_RECEIPT` |
| `display_label` | `VARCHAR(50)` | `NOT NULL` | Neutral labels only: `Requires Review`, `Unusual Entry`, `Odometer Validation`, `Duplicate Suspected`, `Quantity Review` |
| `description` | `TEXT` | `NOT NULL` | Objective explanation (e.g. `Entered 52 L exceeds threshold of 45 L`) |
| `resolution_status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN','REVIEWED','RESOLVED','DISMISSED'))` | |
| `reviewed_by` | `UUID` | `NULL REFERENCES admin_users(id)` | |
| `review_remarks` | `TEXT` | `NULL` | Admin resolution note |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.7 `admin_users` & `admin_sessions`
- **`admin_users`**: `id`, `username (UNIQUE, default 'admin')`, `display_name`, `access_key_hash` (Argon2id/bcrypt), `role ('SUPER_ADMIN','ADMIN')`, `is_active`, `failed_login_attempts`, `locked_until`, `last_login_at`, `created_at`, `updated_at`.
- **`admin_sessions`**: `id`, `admin_user_id (FK)`, `token_jti (UUID UNIQUE)`, `device_info`, `ip_address`, `expires_at`, `revoked_at`, `created_at`.

### 3.8 `audit_logs`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Sequential ordering |
| `actor_type` | `VARCHAR(20)` | `NOT NULL CHECK (actor_type IN ('ADMIN','DRIVER','SYSTEM'))` | |
| `actor_id` | `UUID` | `NULL` | `admin_user.id` or `driver.id` |
| `actor_label` | `VARCHAR(120)` | `NOT NULL` | Snapshot name/username |
| `action` | `VARCHAR(60)` | `NOT NULL` | `FUEL_RECORD_CREATED`, `FUEL_RECORD_UPDATED`, `ADMIN_LOGIN_SUCCESS`, `ADMIN_LOGIN_FAILED`, `VEHICLE_UPDATED`, `DRIVER_ASSIGNED`, `ANOMALY_REVIEWED`, `REPORT_EXPORTED`, `SETTINGS_UPDATED`, etc. |
| `entity_type` | `VARCHAR(40)` | `NOT NULL` | `fuel_record`, `vehicle`, `driver`, `anomaly_flag`, `admin_user`, `report`, `setting` |
| `entity_id` | `VARCHAR(64)` | `NULL` | Target ID |
| `previous_values` | `JSONB` | `NULL` | Prior state before change |
| `new_values` | `JSONB` | `NULL` | New state after change |
| `ip_address` | `INET` | `NULL` | |
| `user_agent` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.9 `application_settings`
Key-value `JSONB` configuration table with defaults seeded on install:
- `allow_driver_override_on_fuel_entry`: `true` (preselects assigned driver, lets driver pick another active driver if substituting)
- `allow_manual_fuel_date_edit`: `false` (drivers cannot backdate unless Admin enables)
- `allow_driver_view_vehicle_history`: `true`
- `strict_block_lower_odometer`: `true` (reject live lower odometer vs flag on offline sync)
- `anomaly_thresholds`: `{ "maxLitresPerEntry": 120, "maxAmountInrPerEntry": 15000, "maxOdometerJumpKm": 1200, "duplicateWindowMinutes": 60, "maxEntriesPerDayPerVehicle": 3, "minCostPerKmInr": 5, "maxCostPerKmInr": 60 }`

---

## 4. Indexing Strategy

- `idx_vehicles_status_order` on `vehicles(status, display_order, vehicle_name)` — fast dashboard load.
- `idx_drivers_status_name` on `drivers(status, full_name)` — fast active driver dropdown.
- `idx_fuel_records_vehicle_captured` on `fuel_records(vehicle_id, captured_at DESC)` — fast latest odometer lookup & vehicle history.
- `idx_fuel_records_date_ist` on `fuel_records(fuel_date_ist DESC)` — fast date-range & monthly reports.
- `idx_fuel_records_driver_date` on `fuel_records(driver_id, fuel_date_ist DESC)` — driver-wise reports.
- `idx_fuel_records_flagged` on `fuel_records(is_flagged, created_at DESC) WHERE is_flagged = TRUE` — partial index for Admin flagged queue.
- `idx_anomaly_flags_open` on `anomaly_flags(resolution_status, created_at DESC)` — open anomaly monitoring.
- `idx_audit_logs_entity` on `audit_logs(entity_type, entity_id, created_at DESC)` and `idx_audit_logs_created` on `audit_logs(created_at DESC)`.
- `idx_admin_sessions_active` on `admin_sessions(token_jti) WHERE revoked_at IS NULL`.

---

## 5. Migration & Seed Strategy

- **Tooling:** Ordered, forward-only SQL migrations in `database/migrations/` (e.g., `001_initial_schema.sql`, `002_indexes.sql`, `003_seed_defaults.sql`) tracked in a `schema_migrations` table via a Node.js migration runner.
- **Idempotent Seeds (`database/seed/`):**
  - 6 School Buses (`Bus 01` – `Bus 06`, category `School Bus`, fuel type `DIESEL`).
  - 3 Force Vehicles (`Force 01` – `Force 03`, category `Force Vehicle`, fuel type `DIESEL`).
  - 9 Initial Drivers (`Driver 01` – `Driver 09` or real school driver names once provided, assigned 1-to-1 to initial 9 vehicles).
  - Default `application_settings`.
  - Initial `admin_users` record hashed from `BOOTSTRAP_ADMIN_KEY` environment variable (never hardcoded in SQL).
