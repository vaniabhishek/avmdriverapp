-- 004_holidays_and_excel_import.sql
-- Admin Holiday Blocking Calendar & Historical Excel Import Support

CREATE TABLE IF NOT EXISTS holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    holiday_date DATE NOT NULL UNIQUE,
    title VARCHAR(120) NOT NULL,
    title_hi VARCHAR(120),
    reason TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holidays_active_date
    ON holidays (holiday_date ASC)
    WHERE is_active = TRUE;
