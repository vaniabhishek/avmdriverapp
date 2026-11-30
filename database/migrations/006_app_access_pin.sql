-- 006_app_access_pin.sql
-- Adds first-level School App Access PIN gate (default PIN: 383060, scrypt hashed)

INSERT INTO application_settings (setting_key, setting_value, description)
VALUES (
    'app_access_pin_hash',
    '"scrypt$ca10a337fd3567193bbdb7aca50aebcb$9d132b0b7b522c64c3ddb7991c0f179256039299d200878d60980f0dbe7501871a9aac1f62db56a20808f149278887801ce82494ed6b0b8112d59b466f886c83"'::jsonb,
    'First-level School App Access PIN hash (managed by School Admin Office)'
)
ON CONFLICT (setting_key) DO NOTHING;
