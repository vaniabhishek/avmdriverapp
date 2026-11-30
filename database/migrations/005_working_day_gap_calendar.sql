-- 005_working_day_gap_calendar.sql
-- Integrates existing holidays calendar with working-day gap calculation,
-- recurring weekly-off config, Sunday/holiday working-day overrides,
-- categories, and vehicle-specific operational exceptions.

-- 1. Drop legacy single-column unique constraint on holidays(holiday_date) if present
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT con.conname
    INTO constraint_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'holidays'
      AND con.contype = 'u'
      AND array_length(con.conkey, 1) = 1
      AND EXISTS (
          SELECT 1
          FROM pg_attribute att
          WHERE att.attrelid = rel.oid
            AND att.attnum = con.conkey[1]
            AND att.attname = 'holiday_date'
      )
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE holidays DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

-- 2. Extend existing holidays table (single source of truth, no duplicate calendar)
ALTER TABLE holidays
    ADD COLUMN IF NOT EXISTS day_type VARCHAR(20) NOT NULL DEFAULT 'HOLIDAY'
        CHECK (day_type IN ('HOLIDAY', 'WORKING_DAY')),
    ADD COLUMN IF NOT EXISTS holiday_category VARCHAR(30) NOT NULL DEFAULT 'SPECIAL'
        CHECK (holiday_category IN ('FESTIVAL', 'GOVERNMENT', 'VACATION', 'SPECIAL', 'WEEKLY_OVERRIDE', 'OTHER')),
    ADD COLUMN IF NOT EXISTS vehicle_id UUID REFERENCES vehicles(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS block_driver_entry BOOLEAN NOT NULL DEFAULT TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_holidays_unique_date_vehicle
    ON holidays (holiday_date, COALESCE(vehicle_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_holidays_active_date_vehicle
    ON holidays (holiday_date ASC, vehicle_id)
    WHERE is_active = TRUE;

-- Deactivate bulk "Sunday Weekly Off" rows previously added as a workaround;
-- Sundays are handled automatically as recurring weekly holidays in gap calculations
-- without blocking driver fuel entry unless explicitly added as a blocked date.
UPDATE holidays
SET is_active = FALSE, updated_at = NOW()
WHERE reason = 'Weekly off' AND title = 'Sunday Weekly Off';

-- 3. Dynamic weekly holiday configuration in application_settings (0 = Sunday)
INSERT INTO application_settings (setting_key, setting_value, description)
VALUES (
    'weekly_holiday_weekdays',
    '[0]'::jsonb,
    'Array of weekday indices (0=Sunday .. 6=Saturday) treated as recurring non-working days'
)
ON CONFLICT (setting_key) DO NOTHING;
