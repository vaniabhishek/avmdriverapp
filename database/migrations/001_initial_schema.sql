-- 001_initial_schema.sql
-- Anshul - Drive App | Supabase PostgreSQL 16 Compatible Schema
-- Note: Fuel Station Name is intentionally excluded per project requirements.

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

-- Sequence for human-readable transaction codes (AVM-YYYYMMDD-0001)
CREATE SEQUENCE IF NOT EXISTS fuel_transaction_seq START WITH 1 INCREMENT BY 1;
