import type { DbClient } from '../../db/pool.js';
import { AppError } from '../../shared/types/api.js';

/**
 * Shared assignment helper used by both Vehicle Management and Driver Management endpoints
 * so driver-vehicle mapping and history remain consistent.
 */
export async function assignDriverToVehicle(
  db: DbClient,
  params: {
    vehicleId: string;
    driverId: string | null;
    adminId: string;
  }
): Promise<{ previousDriverId: string | null; newDriverId: string | null }> {
  const vehicleResult = await db.query<{ id: string; assigned_driver_id: string | null }>(
    'SELECT id, assigned_driver_id FROM vehicles WHERE id = $1',
    [params.vehicleId]
  );
  const vehicle = vehicleResult.rows[0];
  if (!vehicle) {
    throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found.');
  }

  if (params.driverId) {
    const driverResult = await db.query<{ id: string; status: string }>(
      'SELECT id, status FROM drivers WHERE id = $1',
      [params.driverId]
    );
    const driver = driverResult.rows[0];
    if (!driver) {
      throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver not found.');
    }
    if (driver.status !== 'ACTIVE') {
      throw new AppError(400, 'DRIVER_INACTIVE', 'Cannot assign an inactive driver to a vehicle.');
    }
  }

  // Close current open assignment row for this vehicle
  await db.query(
    `UPDATE vehicle_driver_assignments
     SET unassigned_at = NOW()
     WHERE vehicle_id = $1 AND unassigned_at IS NULL`,
    [params.vehicleId]
  );

  if (params.driverId) {
    await db.query(
      `INSERT INTO vehicle_driver_assignments (vehicle_id, driver_id, assigned_by)
       VALUES ($1, $2, $3)`,
      [params.vehicleId, params.driverId, params.adminId]
    );
  }

  await db.query(
    'UPDATE vehicles SET assigned_driver_id = $1, updated_at = NOW() WHERE id = $2',
    [params.driverId, params.vehicleId]
  );

  return {
    previousDriverId: vehicle.assigned_driver_id,
    newDriverId: params.driverId,
  };
}
