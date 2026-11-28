import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import {
  createOptionalAdminAuth,
  createRequireAdminAuth,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, formatSqlTimeToDisplay } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { assignDriverToVehicle } from '../vehicles/assignment.service.js';

const uuidParams = z.object({ id: z.string().uuid() });

const createDriverSchema = z.object({
  driverCode: z.string().trim().min(2).max(20).optional(),
  fullName: z.string().trim().min(2).max(120),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{10,15}$/, 'Enter a valid 10-15 digit mobile number')
    .nullable()
    .optional(),
});

const updateDriverSchema = createDriverSchema.partial().extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

const assignVehicleSchema = z.object({
  vehicleId: z.string().uuid(),
});

export function createDriversRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);
  const optionalAdmin = createOptionalAdminAuth(db);

  router.get('/', optionalAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const isAdmin = Boolean(req.admin);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const whereClause = !isAdmin
        ? "WHERE d.status = 'ACTIVE'"
        : statusFilter === 'ACTIVE' || statusFilter === 'INACTIVE'
        ? `WHERE d.status = '${statusFilter}'`
        : '';

      const result = await db.query(
        `SELECT
           d.id, d.driver_code, d.full_name, d.mobile_number, d.status, d.created_at, d.updated_at,
           v.id AS assigned_vehicle_id, v.vehicle_name AS assigned_vehicle_name
         FROM drivers d
         LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
         ${whereClause}
         ORDER BY d.full_name ASC`
      );
      res.json({ success: true, data: result.rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAdmin, validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const result = await db.query(
        `SELECT
           d.*, v.id AS assigned_vehicle_id, v.vehicle_name AS assigned_vehicle_name
         FROM drivers d
         LEFT JOIN vehicles v ON v.assigned_driver_id = d.id
         WHERE d.id = $1`,
        [id]
      );
      if (result.rowCount === 0) {
        throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver not found.');
      }
      res.json({ success: true, data: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAdmin, validateBody(createDriverSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = req.body as z.infer<typeof createDriverSchema>;
      const code = body.driverCode ?? `DRV-${Date.now().toString().slice(-6)}`;
      const created = await db.query(
        `INSERT INTO drivers (driver_code, full_name, mobile_number)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [code, body.fullName, body.mobileNumber ?? null]
      );

      const driver = created.rows[0]!;
      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'DRIVER_CREATED',
        entityType: 'driver',
        entityId: driver.id as string,
        newValues: body as unknown as Record<string, unknown>,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(201).json({ success: true, message: 'Driver created.', data: driver });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(updateDriverSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        const body = req.body as z.infer<typeof updateDriverSchema>;

        const existingRes = await db.query('SELECT * FROM drivers WHERE id = $1', [id]);
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver not found.');
        }

        const updated = await db.query(
          `UPDATE drivers
           SET full_name = COALESCE($1, full_name),
               mobile_number = CASE WHEN $2::boolean THEN $3 ELSE mobile_number END,
               status = COALESCE($4, status),
               updated_at = NOW()
           WHERE id = $5
           RETURNING *`,
          [
            body.fullName ?? null,
            body.mobileNumber !== undefined,
            body.mobileNumber ?? null,
            body.status ?? null,
            id,
          ]
        );

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'DRIVER_UPDATED',
          entityType: 'driver',
          entityId: id,
          previousValues: existing,
          newValues: body as unknown as Record<string, unknown>,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Driver updated.', data: updated.rows[0] });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/assign-vehicle',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(assignVehicleSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id: driverId } = res.locals.validatedParams as { id: string };
        const { vehicleId } = req.body as z.infer<typeof assignVehicleSchema>;

        const change = await assignDriverToVehicle(db, {
          vehicleId,
          driverId,
          adminId: req.admin!.sub,
        });

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'VEHICLE_ASSIGNED_TO_DRIVER',
          entityType: 'driver',
          entityId: driverId,
          previousValues: { vehicleId, previousDriverId: change.previousDriverId },
          newValues: { vehicleId, newDriverId: driverId },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Vehicle assigned to driver.', data: { vehicleId, driverId } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/:id/fuel-records', requireAdmin, validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const result = await db.query<{
        id: string;
        transaction_code: string;
        vehicle_id: string;
        vehicle_name: string;
        fuel_date_ist: string;
        fuel_time_ist: string;
        odometer_km: number;
        fuel_quantity_litres: string;
        fuel_amount_inr: string;
        record_status: string;
        is_flagged: boolean;
      }>(
        `SELECT fr.id, fr.transaction_code, fr.vehicle_id, v.vehicle_name,
                fr.fuel_date_ist::text, fr.fuel_time_ist::text, fr.odometer_km,
                fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text,
                fr.record_status, fr.is_flagged
         FROM fuel_records fr
         JOIN vehicles v ON v.id = fr.vehicle_id
         WHERE fr.driver_id = $1
         ORDER BY fr.captured_at DESC
         LIMIT 100`,
        [id]
      );

      res.json({
        success: true,
        data: result.rows.map((r) => ({
          ...r,
          fuelDateDisplay: formatIsoDateToDisplay(r.fuel_date_ist),
          fuelTimeDisplay: formatSqlTimeToDisplay(r.fuel_time_ist),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
