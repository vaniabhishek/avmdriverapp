import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import {
  createOptionalAdminAuth,
  createRequireAdminAuth,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.js';
import { imageUpload } from '../../middleware/upload.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import {
  detectAllowedImageMime,
  extensionForMime,
  type StorageProvider,
} from '../../shared/storage/storageProvider.js';
import { AppError } from '../../shared/types/api.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { assignDriverToVehicle } from './assignment.service.js';

const uuidParams = z.object({ id: z.string().uuid() });

const createVehicleSchema = z.object({
  vehicleCode: z.string().trim().min(2).max(20).optional(),
  vehicleName: z.string().trim().min(2).max(80),
  vehicleNumber: z.string().trim().min(2).max(30).nullable().optional(),
  vehicleCategory: z.string().trim().min(2).max(40),
  fuelType: z.enum(['DIESEL', 'PETROL', 'CNG', 'ELECTRIC']).default('DIESEL'),
  tankCapacityLitres: z.number().positive().max(2000).nullable().optional(),
  assignedDriverId: z.string().uuid().nullable().optional(),
  displayOrder: z.number().int().min(1).max(9999).default(100),
});

const updateVehicleSchema = createVehicleSchema.partial().extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

const assignDriverSchema = z.object({
  driverId: z.string().uuid().nullable(),
});

export function createVehiclesRouter(db: DbClient, storage: StorageProvider): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);
  const optionalAdmin = createOptionalAdminAuth(db);

  router.get('/', optionalAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const isAdmin = Boolean(req.admin);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const whereClause = !isAdmin
        ? "WHERE v.status = 'ACTIVE'"
        : statusFilter === 'ACTIVE' || statusFilter === 'INACTIVE'
        ? `WHERE v.status = '${statusFilter}'`
        : '';

      const result = await db.query(
        `SELECT
           v.id, v.vehicle_code, v.vehicle_name, v.vehicle_number, v.vehicle_category,
           v.fuel_type, v.tank_capacity_litres::float8 AS tank_capacity_litres,
           v.photo_storage_key IS NOT NULL AS has_photo,
           v.assigned_driver_id, d.full_name AS assigned_driver_name,
           v.status, v.display_order, v.created_at, v.updated_at,
           (
             SELECT fr.odometer_km::float8
             FROM fuel_records fr
             WHERE fr.vehicle_id = v.id AND fr.record_status <> 'CANCELLED'
             ORDER BY fr.captured_at DESC, fr.created_at DESC
             LIMIT 1
           ) AS latest_odometer_km
         FROM vehicles v
         LEFT JOIN drivers d ON d.id = v.assigned_driver_id
         ${whereClause}
         ORDER BY v.display_order ASC, v.vehicle_name ASC`
      );

      res.json({ success: true, data: result.rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', optionalAdmin, validateParams(uuidParams), async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const result = await db.query(
        `SELECT
           v.id, v.vehicle_code, v.vehicle_name, v.vehicle_number, v.vehicle_category,
           v.fuel_type, v.tank_capacity_litres::float8 AS tank_capacity_litres,
           v.photo_storage_key IS NOT NULL AS has_photo,
           v.assigned_driver_id, d.full_name AS assigned_driver_name,
           v.status, v.display_order, v.created_at, v.updated_at,
           (
             SELECT fr.odometer_km::float8
             FROM fuel_records fr
             WHERE fr.vehicle_id = v.id AND fr.record_status <> 'CANCELLED'
             ORDER BY fr.captured_at DESC, fr.created_at DESC
             LIMIT 1
           ) AS latest_odometer_km
         FROM vehicles v
         LEFT JOIN drivers d ON d.id = v.assigned_driver_id
         WHERE v.id = $1`,
        [id]
      );
      const vehicle = result.rows[0];
      if (!vehicle || (!req.admin && vehicle.status !== 'ACTIVE')) {
        throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found.');
      }
      res.json({ success: true, data: vehicle });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/photo', validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const result = await db.query<{ photo_storage_key: string | null }>(
        'SELECT photo_storage_key FROM vehicles WHERE id = $1',
        [id]
      );
      const key = result.rows[0]?.photo_storage_key;
      if (!key) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', 'Vehicle photo not uploaded.');
      }
      const downloaded = await storage.download(key);
      res.setHeader('Content-Type', downloaded.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(downloaded.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAdmin, validateBody(createVehicleSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = req.body as z.infer<typeof createVehicleSchema>;
      const code = body.vehicleCode ?? `VEH-${Date.now().toString().slice(-6)}`;

      const created = await db.query(
        `INSERT INTO vehicles (
           vehicle_code, vehicle_name, vehicle_number, vehicle_category, fuel_type, tank_capacity_litres, display_order
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          code,
          body.vehicleName,
          body.vehicleNumber ?? null,
          body.vehicleCategory,
          body.fuelType,
          body.tankCapacityLitres ?? null,
          body.displayOrder,
        ]
      );
      const vehicle = created.rows[0]!;

      if (body.assignedDriverId) {
        await assignDriverToVehicle(db, {
          vehicleId: vehicle.id as string,
          driverId: body.assignedDriverId,
          adminId: req.admin!.sub,
        });
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'VEHICLE_CREATED',
        entityType: 'vehicle',
        entityId: vehicle.id as string,
        newValues: body as unknown as Record<string, unknown>,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(201).json({ success: true, message: 'Vehicle created.', data: vehicle });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(updateVehicleSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        const body = req.body as z.infer<typeof updateVehicleSchema>;

        const existingRes = await db.query('SELECT * FROM vehicles WHERE id = $1', [id]);
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found.');
        }

        const updatedRes = await db.query(
          `UPDATE vehicles
           SET vehicle_name = COALESCE($1, vehicle_name),
               vehicle_number = CASE WHEN $2::boolean THEN $3 ELSE vehicle_number END,
               vehicle_category = COALESCE($4, vehicle_category),
               fuel_type = COALESCE($5, fuel_type),
               tank_capacity_litres = CASE WHEN $6::boolean THEN $7 ELSE tank_capacity_litres END,
               status = COALESCE($8, status),
               display_order = COALESCE($9, display_order),
               updated_at = NOW()
           WHERE id = $10
           RETURNING *`,
          [
            body.vehicleName ?? null,
            body.vehicleNumber !== undefined,
            body.vehicleNumber ?? null,
            body.vehicleCategory ?? null,
            body.fuelType ?? null,
            body.tankCapacityLitres !== undefined,
            body.tankCapacityLitres ?? null,
            body.status ?? null,
            body.displayOrder ?? null,
            id,
          ]
        );

        if (body.assignedDriverId !== undefined) {
          await assignDriverToVehicle(db, {
            vehicleId: id,
            driverId: body.assignedDriverId,
            adminId: req.admin!.sub,
          });
        }

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'VEHICLE_UPDATED',
          entityType: 'vehicle',
          entityId: id,
          previousValues: existing,
          newValues: body as unknown as Record<string, unknown>,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Vehicle updated.', data: updatedRes.rows[0] });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/photo',
    requireAdmin,
    validateParams(uuidParams),
    imageUpload.single('photo'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        if (!req.file) {
          throw new AppError(400, 'FILE_REQUIRED', 'Photo file is required.');
        }
        const detectedMime = detectAllowedImageMime(req.file.buffer);
        if (!detectedMime) {
          throw new AppError(415, 'INVALID_IMAGE_FILE', 'File contents must be a valid JPEG, PNG, or WEBP image.');
        }

        const existingRes = await db.query<{ photo_storage_key: string | null }>(
          'SELECT photo_storage_key FROM vehicles WHERE id = $1',
          [id]
        );
        if (existingRes.rowCount === 0) {
          throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found.');
        }

        const ext = extensionForMime(detectedMime);
        const key = `vehicles/${id}/${crypto.randomUUID()}.${ext}`;
        await storage.upload(key, req.file.buffer, detectedMime);

        const oldKey = existingRes.rows[0]?.photo_storage_key;
        await db.query('UPDATE vehicles SET photo_storage_key = $1, updated_at = NOW() WHERE id = $2', [key, id]);
        if (oldKey) {
          await storage.remove(oldKey).catch(() => undefined);
        }

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'VEHICLE_PHOTO_UPDATED',
          entityType: 'vehicle',
          entityId: id,
          previousValues: { photo_storage_key: oldKey },
          newValues: { photo_storage_key: key },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Vehicle photo uploaded.', data: { vehicleId: id, hasPhoto: true } });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/assign-driver',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(assignDriverSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        const { driverId } = req.body as z.infer<typeof assignDriverSchema>;

        const change = await assignDriverToVehicle(db, {
          vehicleId: id,
          driverId,
          adminId: req.admin!.sub,
        });

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'DRIVER_ASSIGNED',
          entityType: 'vehicle',
          entityId: id,
          previousValues: { assignedDriverId: change.previousDriverId },
          newValues: { assignedDriverId: change.newDriverId },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Driver assignment updated.', data: change });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
