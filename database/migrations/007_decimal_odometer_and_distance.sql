-- 007_decimal_odometer_and_distance.sql
-- Allow decimal (up to 2 decimal places) for odometer readings and calculated distance (km).

ALTER TABLE fuel_records
    ALTER COLUMN odometer_km TYPE NUMERIC(10, 2) USING odometer_km::NUMERIC(10, 2),
    ALTER COLUMN previous_odometer_km TYPE NUMERIC(10, 2) USING previous_odometer_km::NUMERIC(10, 2),
    ALTER COLUMN distance_travelled_km TYPE NUMERIC(10, 2) USING distance_travelled_km::NUMERIC(10, 2);
