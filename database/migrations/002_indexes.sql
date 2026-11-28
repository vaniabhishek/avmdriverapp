-- 002_indexes.sql
-- Performance and integrity indexes for Anshul - Drive App

CREATE INDEX IF NOT EXISTS idx_vehicles_status_order
    ON vehicles (status, display_order, vehicle_name);

CREATE INDEX IF NOT EXISTS idx_drivers_status_name
    ON drivers (status, full_name);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_vehicle_assignment
    ON vehicle_driver_assignments (vehicle_id)
    WHERE unassigned_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_fuel_records_vehicle_captured
    ON fuel_records (vehicle_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_fuel_records_date_ist
    ON fuel_records (fuel_date_ist DESC);

CREATE INDEX IF NOT EXISTS idx_fuel_records_driver_date
    ON fuel_records (driver_id, fuel_date_ist DESC);

CREATE INDEX IF NOT EXISTS idx_fuel_records_flagged
    ON fuel_records (is_flagged, created_at DESC)
    WHERE is_flagged = TRUE;

CREATE INDEX IF NOT EXISTS idx_fuel_attachments_record
    ON fuel_record_attachments (fuel_record_id)
    WHERE fuel_record_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_anomaly_flags_open
    ON anomaly_flags (resolution_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_anomaly_flags_record
    ON anomaly_flags (fuel_record_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
    ON audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
    ON audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_active
    ON admin_sessions (token_jti)
    WHERE revoked_at IS NULL;
