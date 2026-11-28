-- supabase_full_setup.sql
-- Consolidated setup script for Supabase SQL Editor (Schema + Indexes + Initial Seed)
-- Note: For production Admin user bootstrap, run `npm run db:seed` in backend/ with BOOTSTRAP_ADMIN_KEY set,
-- or insert an scrypt-hashed admin_users row via backend CLI.

-- 1. Tables
CREATE TABLE IF NOT EXISTS drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_code VARCHAR(20) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL,
    mobile_number VARCHAR(15) UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_code VARCHAR(20) NOT NULL UNIQUE,
    vehicle_name VARCHAR(80) NOT NULL,
    vehicle_number VARCHAR(30) UNIQUE,
    vehicle_category VARCHAR(40) NOT NULL,
    fuel_type VARCHAR(20) NOT NULL DEFAULT 'DIESEL'
        CHECK (fuel_type IN ('DIESEL', 'PETROL', 'CNG', 'ELECTRIC')),
    photo_storage_key TEXT,
    assigned_driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'INACTIVE')),
    display_order INTEGER NOT NULL DEFAULT 100,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(60) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    access_key_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'ADMIN'
        CHECK (role IN ('SUPER_ADMIN', 'ADMIN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_jti UUID NOT NULL UNIQUE,
    device_info VARCHAR(255),
    ip_address INET,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_driver_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    unassigned_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS fuel_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_code VARCHAR(30) NOT NULL UNIQUE,
    client_transaction_id UUID NOT NULL UNIQUE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
    fuel_date_ist DATE NOT NULL,
    fuel_time_ist TIME NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    odometer_km INTEGER NOT NULL CHECK (odometer_km >= 0),
    previous_odometer_km INTEGER CHECK (previous_odometer_km >= 0),
    distance_travelled_km INTEGER,
    fuel_quantity_litres NUMERIC(10, 2) NOT NULL CHECK (fuel_quantity_litres > 0),
    fuel_amount_inr NUMERIC(12, 2) NOT NULL CHECK (fuel_amount_inr > 0),
    remarks TEXT,
    submission_source VARCHAR(20) NOT NULL DEFAULT 'ONLINE'
        CHECK (submission_source IN ('ONLINE', 'OFFLINE_SYNC')),
    record_status VARCHAR(25) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (record_status IN ('SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED')),
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fuel_record_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fuel_record_id UUID REFERENCES fuel_records(id) ON DELETE CASCADE,
    attachment_type VARCHAR(30) NOT NULL DEFAULT 'RECEIPT'
        CHECK (attachment_type IN ('RECEIPT')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (
            (status = 'PENDING' AND fuel_record_id IS NULL) OR
            (status = 'LINKED' AND fuel_record_id IS NOT NULL)
        ),
    storage_key TEXT NOT NULL UNIQUE,
    mime_type VARCHAR(50) NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    sha256_checksum VARCHAR(64) NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS anomaly_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fuel_record_id UUID NOT NULL REFERENCES fuel_records(id) ON DELETE CASCADE,
    rule_code VARCHAR(50) NOT NULL,
    display_label VARCHAR(50) NOT NULL
        CHECK (display_label IN (
            'Requires Review',
            'Unusual Entry',
            'Odometer Validation',
            'Duplicate Suspected',
            'Quantity Review'
        )),
    description TEXT NOT NULL,
    resolution_status VARCHAR(20) NOT NULL DEFAULT 'OPEN'
        CHECK (resolution_status IN ('OPEN', 'REVIEWED', 'RESOLVED', 'DISMISSED')),
    reviewed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    review_remarks TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_type VARCHAR(20) NOT NULL CHECK (actor_type IN ('ADMIN', 'DRIVER', 'SYSTEM')),
    actor_id UUID,
    actor_label VARCHAR(120) NOT NULL,
    action VARCHAR(60) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(64),
    previous_values JSONB,
    new_values JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS application_settings (
    setting_key VARCHAR(80) PRIMARY KEY,
    setting_value JSONB NOT NULL,
    description TEXT,
    updated_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS fuel_transaction_seq START WITH 1 INCREMENT BY 1;

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_vehicles_status_order ON vehicles (status, display_order, vehicle_name);
CREATE INDEX IF NOT EXISTS idx_drivers_status_name ON drivers (status, full_name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_vehicle_assignment ON vehicle_driver_assignments (vehicle_id) WHERE unassigned_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_records_vehicle_captured ON fuel_records (vehicle_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_records_date_ist ON fuel_records (fuel_date_ist DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_records_driver_date ON fuel_records (driver_id, fuel_date_ist DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_records_flagged ON fuel_records (is_flagged, created_at DESC) WHERE is_flagged = TRUE;
CREATE INDEX IF NOT EXISTS idx_fuel_attachments_record ON fuel_record_attachments (fuel_record_id) WHERE fuel_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_anomaly_flags_open ON anomaly_flags (resolution_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomaly_flags_record ON anomaly_flags (fuel_record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_active ON admin_sessions (token_jti) WHERE revoked_at IS NULL;

-- 3. Migration Tracking & Initial Seed
CREATE TABLE IF NOT EXISTS schema_migrations (
    filename VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (filename)
VALUES ('001_initial_schema.sql'), ('002_indexes.sql')
ON CONFLICT (filename) DO NOTHING;

INSERT INTO drivers (driver_code, full_name, mobile_number, status)
VALUES
    ('DRV-001', 'Driver 01', NULL, 'ACTIVE'),
    ('DRV-002', 'Driver 02', NULL, 'ACTIVE'),
    ('DRV-003', 'Driver 03', NULL, 'ACTIVE'),
    ('DRV-004', 'Driver 04', NULL, 'ACTIVE'),
    ('DRV-005', 'Driver 05', NULL, 'ACTIVE'),
    ('DRV-006', 'Driver 06', NULL, 'ACTIVE'),
    ('DRV-007', 'Driver 07', NULL, 'ACTIVE'),
    ('DRV-008', 'Driver 08', NULL, 'ACTIVE'),
    ('DRV-009', 'Driver 09', NULL, 'ACTIVE')
ON CONFLICT (driver_code) DO NOTHING;

INSERT INTO vehicles (vehicle_code, vehicle_name, vehicle_number, vehicle_category, fuel_type, assigned_driver_id, status, display_order)
SELECT v.vehicle_code, v.vehicle_name, NULL, v.vehicle_category, 'DIESEL', d.id, 'ACTIVE', v.display_order
FROM (
    VALUES
        ('VEH-001', 'Bus 01', 'School Bus', 1, 'DRV-001'),
        ('VEH-002', 'Bus 02', 'School Bus', 2, 'DRV-002'),
        ('VEH-003', 'Bus 03', 'School Bus', 3, 'DRV-003'),
        ('VEH-004', 'Bus 04', 'School Bus', 4, 'DRV-004'),
        ('VEH-005', 'Bus 05', 'School Bus', 5, 'DRV-005'),
        ('VEH-006', 'Bus 06', 'School Bus', 6, 'DRV-006'),
        ('VEH-007', 'Force 01', 'Force Vehicle', 7, 'DRV-007'),
        ('VEH-008', 'Force 02', 'Force Vehicle', 8, 'DRV-008'),
        ('VEH-009', 'Force 03', 'Force Vehicle', 9, 'DRV-009')
) AS v(vehicle_code, vehicle_name, vehicle_category, display_order, driver_code)
LEFT JOIN drivers d ON d.driver_code = v.driver_code
ON CONFLICT (vehicle_code) DO NOTHING;

INSERT INTO vehicle_driver_assignments (vehicle_id, driver_id)
SELECT veh.id, veh.assigned_driver_id
FROM vehicles veh
WHERE veh.assigned_driver_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM vehicle_driver_assignments vda
      WHERE vda.vehicle_id = veh.id AND vda.unassigned_at IS NULL
  );

INSERT INTO application_settings (setting_key, setting_value, description)
VALUES
    ('allow_driver_override_on_fuel_entry', 'true'::jsonb, 'Allow driver to select a different active driver if substituting on a vehicle'),
    ('allow_manual_fuel_date_edit', 'false'::jsonb, 'Restrict manual fuel date modification in Driver Mode unless explicitly enabled'),
    ('allow_driver_view_vehicle_history', 'true'::jsonb, 'Permit drivers to view read-only fuel history for a selected vehicle'),
    ('strict_block_lower_odometer', 'true'::jsonb, 'Reject live online submissions whose odometer is lower than previous valid reading'),
    ('anomaly_thresholds', '{
        "maxLitresPerEntry": 120,
        "maxAmountInrPerEntry": 15000,
        "maxOdometerJumpKm": 1200,
        "duplicateWindowMinutes": 60,
        "maxEntriesPerDayPerVehicle": 3,
        "minCostPerKmInr": 5,
        "maxCostPerKmInr": 60
    }'::jsonb, 'Configurable thresholds for neutral anomaly monitoring')
ON CONFLICT (setting_key) DO NOTHING;
