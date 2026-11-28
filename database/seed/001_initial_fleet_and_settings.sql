-- 001_initial_fleet_and_settings.sql
-- Idempotent seed data for Anshul Vidhya Mandir initial fleet (6 Buses, 3 Force Vehicles, 9 Drivers)
-- All records are fully editable and expandable through Admin Mode.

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
      SELECT 1
      FROM vehicle_driver_assignments vda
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
