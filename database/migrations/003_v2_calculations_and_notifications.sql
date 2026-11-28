-- 003_v2_calculations_and_notifications.sql
-- Report Module, Full-Tank Mileage Calculations, Tank Capacity, and Admin Push Notifications

-- 1. Optional per-vehicle tank capacity for abnormal fuel quantity flagging
ALTER TABLE vehicles
    ADD COLUMN IF NOT EXISTS tank_capacity_litres NUMERIC(8, 2)
    CHECK (tank_capacity_litres IS NULL OR tank_capacity_litres > 0);

-- 2. Store full-tank gap & mileage directly on fuel_records (maintained by FuelCalculationService)
ALTER TABLE fuel_records
    ADD COLUMN IF NOT EXISTS fuel_filling_gap_days INTEGER,
    ADD COLUMN IF NOT EXISTS mileage_km_per_litre NUMERIC(8, 2);

-- Deterministic chronological lookup index for per-vehicle recalculation & reporting
CREATE INDEX IF NOT EXISTS idx_fuel_records_vehicle_chrono
    ON fuel_records (vehicle_id, fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC)
    WHERE record_status <> 'CANCELLED';

-- 3. Backfill previous_odometer_km, distance_travelled_km, fuel_filling_gap_days, mileage_km_per_litre
WITH ordered AS (
    SELECT
        id,
        vehicle_id,
        fuel_date_ist,
        odometer_km,
        fuel_quantity_litres,
        LAG(odometer_km) OVER (
            PARTITION BY vehicle_id
            ORDER BY fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC
        ) AS prev_odo,
        LAG(fuel_date_ist) OVER (
            PARTITION BY vehicle_id
            ORDER BY fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC
        ) AS prev_date
    FROM fuel_records
    WHERE record_status <> 'CANCELLED'
)
UPDATE fuel_records fr
SET
    previous_odometer_km = ordered.prev_odo,
    distance_travelled_km = CASE
        WHEN ordered.prev_odo IS NOT NULL AND ordered.odometer_km >= ordered.prev_odo
            THEN ordered.odometer_km - ordered.prev_odo
        ELSE NULL
    END,
    fuel_filling_gap_days = CASE
        WHEN ordered.prev_date IS NOT NULL
            THEN (ordered.fuel_date_ist - ordered.prev_date)
        ELSE NULL
    END,
    mileage_km_per_litre = CASE
        WHEN ordered.prev_odo IS NOT NULL
             AND ordered.odometer_km > ordered.prev_odo
             AND ordered.fuel_quantity_litres > 0
            THEN ROUND(((ordered.odometer_km - ordered.prev_odo)::numeric / ordered.fuel_quantity_litres), 2)
        ELSE NULL
    END
FROM ordered
WHERE fr.id = ordered.id;

-- 4. Lock driver override off by default (fixed driver per vehicle) and enrich anomaly thresholds
UPDATE application_settings
SET setting_value = 'false'::jsonb,
    description = 'Fixed assigned driver per vehicle (driver exchange disabled by default)',
    updated_at = NOW()
WHERE setting_key = 'allow_driver_override_on_fuel_entry';

UPDATE application_settings
SET setting_value = setting_value || '{
    "minMileageKmPerLitre": 2.0,
    "maxMileageKmPerLitre": 25.0,
    "minFuelPricePerLitreInr": 65.0,
    "maxFuelPricePerLitreInr": 125.0
}'::jsonb,
    updated_at = NOW()
WHERE setting_key = 'anomaly_thresholds';

-- 5. Real-time Admin Notification tables (strictly minimal & deduplicated)
CREATE TABLE IF NOT EXISTS admin_device_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    session_id UUID REFERENCES admin_sessions(id) ON DELETE SET NULL,
    fcm_token TEXT NOT NULL UNIQUE,
    platform VARCHAR(20) NOT NULL DEFAULT 'android',
    preferred_language VARCHAR(5) NOT NULL DEFAULT 'en'
        CHECK (preferred_language IN ('en', 'hi')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_device_tokens_active
    ON admin_device_tokens (admin_user_id, is_active)
    WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS admin_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    fuel_record_id UUID NOT NULL REFERENCES fuel_records(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    notification_type VARCHAR(30) NOT NULL
        CHECK (notification_type IN ('FUEL_ENTRY', 'ANOMALY_ALERT')),
    payload_json JSONB NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_cleared BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_admin_fuel_notification UNIQUE (admin_user_id, fuel_record_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_inbox
    ON admin_notifications (admin_user_id, is_cleared, is_read, created_at DESC);
