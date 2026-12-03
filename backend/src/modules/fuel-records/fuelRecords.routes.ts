import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { withTransaction, type DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { excelUpload, imageUpload } from '../../middleware/upload.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import {
  detectAllowedImageMime,
  extensionForMime,
  type StorageProvider,
} from '../../shared/storage/storageProvider.js';
import { AppError } from '../../shared/types/api.js';
import { sha256Hex } from '../../shared/utils/crypto.js';
import { formatIsoDateToDisplay, formatSqlTimeToDisplay, toIstParts } from '../../shared/utils/istDate.js';
import { evaluateFuelAnomalies } from '../anomalies/anomaly.engine.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { findActiveBlockingHolidayForDate } from '../holidays/holidays.routes.js';
import {
  dispatchFuelEntryNotifications,
  type FuelNotificationPayload,
} from '../notifications/notifications.service.js';
import { loadAppSettings } from '../settings/settings.routes.js';
import { buildFuelImportTemplateBuffer, importFuelRecordsFromExcel } from './excelImport.service.js';
import {
  computeFuelMetrics,
  computeWorkingDayGapBreakdown,
  loadWorkingDayCalendarConfig,
  recalculateVehicleChain,
} from './fuelCalculation.service.js';

const uuidParams = z.object({ id: z.string().uuid() });

// Strict schema ensures unapproved fields (e.g. fuelStationName) are rejected outright.
const createFuelRecordSchema = z
  .object({
    clientTransactionId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    driverId: z.string().uuid().optional(),
    capturedAt: z.string().datetime().optional(),
    odometerKm: z.number().nonnegative().max(9_999_999).nullable().optional(),
    fuelQuantityLitres: z.number().positive().max(2000),
    fuelAmountInr: z.number().positive().max(500_000),
    receiptUploadId: z.string().uuid(),
    remarks: z.string().trim().max(500).nullable().optional(),
    submissionSource: z.enum(['ONLINE', 'OFFLINE_SYNC']).default('ONLINE'),
  })
  .strict();

const adminCreateHistoricalSchema = z
  .object({
    vehicleId: z.string().uuid(),
    fuelDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fuelTimeSql: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default('12:00:00'),
    odometerKm: z.number().nonnegative().max(9_999_999).nullable().optional(),
    fuelQuantityLitres: z.number().positive().max(2000),
    fuelAmountInr: z.number().positive().max(500_000),
    receiptUploadId: z.string().uuid().optional(),
    remarks: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const adminUpdateFuelRecordSchema = z
  .object({
    fuelDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    fuelTimeSql: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    odometerKm: z.number().nonnegative().max(9_999_999).optional(),
    fuelQuantityLitres: z.number().positive().max(2000).optional(),
    fuelAmountInr: z.number().positive().max(500_000).optional(),
    remarks: z.string().trim().max(500).nullable().optional(),
    recordStatus: z.enum(['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED']).optional(),
  })
  .strict();

const syncBatchSchema = z
  .object({
    records: z.array(createFuelRecordSchema).min(1).max(25),
  })
  .strict();

interface FuelCreationContext {
  db: DbClient;
  input: z.infer<typeof createFuelRecordSchema>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

async function createOrReplayFuelRecord(ctx: FuelCreationContext): Promise<{
  replayed: boolean;
  data: Record<string, unknown>;
  notificationPayload?: FuelNotificationPayload;
}> {
  const { db, input } = ctx;

  // 1. Idempotency check
  const existingReplay = await db.query<{
    id: string;
    transaction_code: string;
    client_transaction_id: string;
    fuel_date_ist: string;
    fuel_time_ist: string;
    odometer_km: number;
    previous_odometer_km: number | null;
    distance_travelled_km: number | null;
    fuel_filling_gap_days: number | null;
    mileage_km_per_litre: string | null;
    fuel_quantity_litres: string;
    fuel_amount_inr: string;
    record_status: string;
    is_flagged: boolean;
    vehicle_name: string;
    driver_name: string;
  }>(
    `SELECT fr.id, fr.transaction_code, fr.client_transaction_id, fr.fuel_date_ist::text,
            fr.fuel_time_ist::text, fr.odometer_km, fr.previous_odometer_km,
            fr.distance_travelled_km, fr.fuel_filling_gap_days, fr.mileage_km_per_litre::text,
            fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text,
            fr.record_status, fr.is_flagged, v.vehicle_name, d.full_name AS driver_name
     FROM fuel_records fr
     JOIN vehicles v ON v.id = fr.vehicle_id
     JOIN drivers d ON d.id = fr.driver_id
     WHERE fr.client_transaction_id = $1`,
    [input.clientTransactionId]
  );

  if (existingReplay.rows[0]) {
    const row = existingReplay.rows[0];
    return {
      replayed: true,
      data: {
        id: row.id,
        transactionCode: row.transaction_code,
        clientTransactionId: row.client_transaction_id,
        vehicleName: row.vehicle_name,
        driverName: row.driver_name,
        fuelDateIst: formatIsoDateToDisplay(row.fuel_date_ist),
        fuelTimeIst: formatSqlTimeToDisplay(row.fuel_time_ist),
        odometerKm: Number(row.odometer_km),
        previousOdometerKm:
          row.previous_odometer_km !== null ? Number(row.previous_odometer_km) : null,
        distanceTravelledKm:
          row.distance_travelled_km !== null ? Number(row.distance_travelled_km) : null,
        gapDays: row.fuel_filling_gap_days,
        mileageKmPerLitre: row.mileage_km_per_litre ? Number(row.mileage_km_per_litre) : null,
        fuelQuantityLitres: Number(row.fuel_quantity_litres),
        fuelAmountInr: Number(row.fuel_amount_inr),
        recordStatus: row.record_status,
        isFlagged: row.is_flagged,
        idempotentReplay: true,
      },
    };
  }

  // 2. Validate vehicle, fixed assigned driver, pending attachment, and settings
  const settings = await loadAppSettings(db);

  const vehicleRes = await db.query<{
    id: string;
    vehicle_name: string;
    vehicle_category: string;
    status: string;
    assigned_driver_id: string | null;
    tank_capacity_litres: string | null;
  }>(
    'SELECT id, vehicle_name, vehicle_category, status, assigned_driver_id, tank_capacity_litres::text FROM vehicles WHERE id = $1',
    [input.vehicleId]
  );
  const vehicle = vehicleRes.rows[0];
  if (!vehicle || vehicle.status !== 'ACTIVE') {
    throw new AppError(400, 'INVALID_VEHICLE', 'Selected vehicle is unavailable or inactive.');
  }

  const isForceVehicle =
    (vehicle.vehicle_category ?? '').toLowerCase().includes('force') ||
    (vehicle.vehicle_name ?? '').toLowerCase().includes('force');
  const odometerProvided = input.odometerKm !== undefined && input.odometerKm !== null;
  if (!odometerProvided && !isForceVehicle) {
    throw new AppError(400, 'ODOMETER_REQUIRED', 'Odometer reading is required for this vehicle.');
  }

  // Vehicle has a fixed assigned driver; fallback to vehicle's assigned_driver_id
  const resolvedDriverId = vehicle.assigned_driver_id ?? input.driverId;
  if (!resolvedDriverId) {
    throw new AppError(400, 'DRIVER_NOT_ASSIGNED', 'No fixed driver is assigned to this vehicle.');
  }

  const driverRes = await db.query<{ id: string; full_name: string; status: string }>(
    'SELECT id, full_name, status FROM drivers WHERE id = $1',
    [resolvedDriverId]
  );
  const driver = driverRes.rows[0];
  if (!driver || driver.status !== 'ACTIVE') {
    throw new AppError(400, 'INVALID_DRIVER', 'Assigned driver is unavailable or inactive.');
  }

  const receiptRes = await db.query<{ id: string; status: string }>(
    'SELECT id, status FROM fuel_record_attachments WHERE id = $1',
    [input.receiptUploadId]
  );
  const receipt = receiptRes.rows[0];
  if (!receipt) {
    throw new AppError(400, 'RECEIPT_REQUIRED', 'Uploaded fuel receipt was not found.');
  }
  if (receipt.status !== 'PENDING') {
    throw new AppError(409, 'RECEIPT_ALREADY_LINKED', 'This receipt upload is already linked to a fuel record.');
  }

  // 3. Date/Time resolution & future-date validation (Asia/Kolkata)
  const serverNow = new Date();
  const todayIst = toIstParts(serverNow);
  const capturedDate = input.capturedAt ? new Date(input.capturedAt) : serverNow;

  const ist = toIstParts(capturedDate);
  if (ist.isoDate > todayIst.isoDate) {
    throw new AppError(400, 'FUTURE_DATE_NOT_ALLOWED', 'Fuel filling date cannot be in the future.');
  }

  const holiday = await findActiveBlockingHolidayForDate(db, ist.isoDate, vehicle.id);
  if (holiday) {
    throw new AppError(
      403,
      'HOLIDAY_BLOCKED',
      `Fuel entry is blocked on holiday (${holiday.title} - ${formatIsoDateToDisplay(holiday.holiday_date)}).`
    );
  }

  // 4. Immediately preceding valid entry for the same vehicle (even across months)
  const prevRes = await db.query<{ odometer_km: number; fuel_date_ist: string }>(
    `SELECT odometer_km, fuel_date_ist::text
     FROM fuel_records
     WHERE vehicle_id = $1
       AND record_status <> 'CANCELLED'
       AND (fuel_date_ist, fuel_time_ist, captured_at, created_at) <= ($2::date, $3::time, $4::timestamptz, NOW())
     ORDER BY fuel_date_ist DESC, fuel_time_ist DESC, captured_at DESC, created_at DESC
     LIMIT 1`,
    [input.vehicleId, ist.isoDate, ist.sqlTime, capturedDate.toISOString()]
  );
  const previousOdometerKm =
    prevRes.rows[0]?.odometer_km !== undefined && prevRes.rows[0]?.odometer_km !== null
      ? Number(prevRes.rows[0].odometer_km)
      : null;
  const previousDateIso = prevRes.rows[0]?.fuel_date_ist ?? null;
  const effectiveOdometerKm = odometerProvided ? input.odometerKm! : (previousOdometerKm ?? 0);

  if (
    odometerProvided &&
    previousOdometerKm !== null &&
    effectiveOdometerKm < previousOdometerKm &&
    input.submissionSource === 'ONLINE' &&
    settings.strictBlockLowerOdometer
  ) {
    throw new AppError(
      400,
      'ODOMETER_LOWER_THAN_PREVIOUS',
      `Current odometer (${effectiveOdometerKm} km) cannot be lower than previous valid reading (${previousOdometerKm} km).`,
      [{ field: 'odometerKm', issue: `Must be >= ${previousOdometerKm}` }]
    );
  }

  const calendarConfig = await loadWorkingDayCalendarConfig(db);
  const metrics = computeFuelMetrics({
    currentOdometerKm: effectiveOdometerKm,
    currentDateIso: ist.isoDate,
    currentLitres: input.fuelQuantityLitres,
    previousOdometerKm,
    previousDateIso,
    vehicleId: vehicle.id,
    calendar: calendarConfig,
  });

  // 5. Check duplicate window & daily frequency (legitimate multiple entries per day allowed outside narrow window)
  const dupRes = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM fuel_records
     WHERE vehicle_id = $1
       AND record_status <> 'CANCELLED'
       AND ABS(EXTRACT(EPOCH FROM (captured_at - $2::timestamptz))) <= $3 * 60
       AND (
         ($4::boolean AND odometer_km = $5)
         OR (fuel_quantity_litres = $6 AND fuel_amount_inr = $7)
       )`,
    [
      input.vehicleId,
      capturedDate.toISOString(),
      settings.anomalyThresholds.duplicateWindowMinutes,
      odometerProvided,
      effectiveOdometerKm,
      input.fuelQuantityLitres,
      input.fuelAmountInr,
    ]
  );
  const hasRecentDuplicate = Number(dupRes.rows[0]?.count ?? '0') > 0;

  const todayCountRes = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM fuel_records
     WHERE vehicle_id = $1 AND fuel_date_ist = $2::date AND record_status <> 'CANCELLED'`,
    [input.vehicleId, ist.isoDate]
  );
  const entriesTodayForVehicle = Number(todayCountRes.rows[0]?.count ?? '0');

  const anomalies = evaluateFuelAnomalies({
    odometerKm: effectiveOdometerKm,
    previousOdometerKm: odometerProvided ? previousOdometerKm : null,
    fuelQuantityLitres: input.fuelQuantityLitres,
    fuelAmountInr: input.fuelAmountInr,
    vehicleTankCapacityLitres: vehicle.tank_capacity_litres ? Number(vehicle.tank_capacity_litres) : null,
    hasReceipt: true,
    hasRecentDuplicate,
    entriesTodayForVehicle,
    thresholds: settings.anomalyThresholds,
  });

  const isFlagged = anomalies.length > 0;
  const recordStatus = isFlagged ? 'UNDER_REVIEW' : 'SUBMITTED';

  // Generate human-readable transaction code
  const seqRes = await db.query<{ seq: string }>("SELECT nextval('fuel_transaction_seq')::text AS seq");
  const seqPadded = (seqRes.rows[0]?.seq ?? '1').padStart(4, '0');
  const transactionCode = `AVM-${ist.compactDate}-${seqPadded}`;

  const insertRes = await db.query<{ id: string }>(
    `INSERT INTO fuel_records (
       transaction_code, client_transaction_id, vehicle_id, driver_id,
       fuel_date_ist, fuel_time_ist, captured_at, odometer_km, previous_odometer_km,
       distance_travelled_km, fuel_filling_gap_days, mileage_km_per_litre,
       fuel_quantity_litres, fuel_amount_inr, remarks,
       submission_source, record_status, is_flagged
     ) VALUES (
       $1, $2, $3, $4,
       $5::date, $6::time, $7::timestamptz, $8, $9,
       $10, $11, $12,
       $13, $14, $15,
       $16, $17, $18
     ) RETURNING id`,
    [
      transactionCode,
      input.clientTransactionId,
      input.vehicleId,
      driver.id,
      ist.isoDate,
      ist.sqlTime,
      capturedDate.toISOString(),
      effectiveOdometerKm,
      metrics.previousOdometerKm,
      metrics.distanceTravelledKm,
      metrics.gapDays,
      metrics.mileageKmPerLitre,
      input.fuelQuantityLitres,
      input.fuelAmountInr,
      input.remarks ?? null,
      input.submissionSource,
      recordStatus,
      isFlagged,
    ]
  );

  const recordId = insertRes.rows[0]!.id;

  // Link receipt attachment
  await db.query(
    `UPDATE fuel_record_attachments
     SET fuel_record_id = $1, status = 'LINKED'
     WHERE id = $2 AND status = 'PENDING'`,
    [recordId, input.receiptUploadId]
  );

  // Persist anomaly flags
  for (const flag of anomalies) {
    await db.query(
      `INSERT INTO anomaly_flags (fuel_record_id, rule_code, display_label, description)
       VALUES ($1, $2, $3, $4)`,
      [recordId, flag.ruleCode, flag.displayLabel, flag.description]
    );
  }

  // Recalculate chain if an offline or backdated entry arrived chronologically earlier than newer entries
  const isBackdated = ist.isoDate < todayIst.isoDate;
  if (input.submissionSource === 'OFFLINE_SYNC' || isBackdated) {
    await recalculateVehicleChain(db, input.vehicleId);
  }

  await writeAuditLog(db, {
    actorType: 'DRIVER',
    actorId: driver.id,
    actorLabel: driver.full_name,
    action: input.submissionSource === 'OFFLINE_SYNC' ? 'FUEL_RECORD_SYNCED' : 'FUEL_RECORD_CREATED',
    entityType: 'fuel_record',
    entityId: recordId,
    newValues: {
      transactionCode,
      vehicleId: vehicle.id,
      vehicleName: vehicle.vehicle_name,
      odometerKm: effectiveOdometerKm,
      odometerProvided,
      fuelQuantityLitres: input.fuelQuantityLitres,
      fuelAmountInr: input.fuelAmountInr,
      gapDays: metrics.gapDays,
      mileageKmPerLitre: metrics.mileageKmPerLitre,
      isFlagged,
    },
    ipAddress: ctx.ipAddress ?? null,
    userAgent: ctx.userAgent ?? null,
  });

  return {
    replayed: false,
    data: {
      id: recordId,
      transactionCode,
      clientTransactionId: input.clientTransactionId,
      vehicleName: vehicle.vehicle_name,
      driverName: driver.full_name,
      fuelDateIst: ist.displayDate,
      fuelTimeIst: ist.displayTime,
      odometerKm: effectiveOdometerKm,
      previousOdometerKm: metrics.previousOdometerKm,
      distanceTravelledKm: metrics.distanceTravelledKm,
      gapDays: metrics.gapDays,
      mileageKmPerLitre: metrics.mileageKmPerLitre,
      fuelQuantityLitres: input.fuelQuantityLitres,
      fuelAmountInr: input.fuelAmountInr,
      recordStatus,
      isFlagged,
      idempotentReplay: false,
    },
    notificationPayload: {
      fuelRecordId: recordId,
      transactionCode,
      vehicleId: vehicle.id,
      vehicleName: vehicle.vehicle_name,
      fuelDateDisplay: ist.displayDate,
      fuelTimeDisplay: ist.displayTime,
      fuelQuantityLitres: input.fuelQuantityLitres,
      fuelAmountInr: input.fuelAmountInr,
      odometerKm: effectiveOdometerKm,
      distanceTravelledKm: metrics.distanceTravelledKm,
      mileageKmPerLitre: metrics.mileageKmPerLitre,
      workingDayGapDays: metrics.gapDays,
      isFlagged,
      flagLabels: anomalies.map((a) => a.displayLabel),
    },
  };
}

export function createFuelRecordsRouter(
  db: DbClient,
  storage: StorageProvider,
  runInTx: <T>(fn: (txDb: DbClient) => Promise<T>) => Promise<T> = (fn) => withTransaction(fn)
): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  // DriverScope: Upload fuel receipt photo before/during submission
  router.post('/receipts', imageUpload.single('receipt'), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'Receipt image file is required.');
      }
      const detectedMime = detectAllowedImageMime(req.file.buffer);
      if (!detectedMime) {
        throw new AppError(415, 'INVALID_IMAGE_FILE', 'File contents must be a valid JPEG, PNG, or WEBP image.');
      }

      const now = toIstParts(new Date());
      const [dd, mm, yyyy] = now.displayDate.split('-');
      const ext = extensionForMime(detectedMime);
      const storageKey = `receipts/${yyyy}/${mm}/${dd}-${crypto.randomUUID()}.${ext}`;
      const checksum = sha256Hex(req.file.buffer);

      await storage.upload(storageKey, req.file.buffer, detectedMime);

      const inserted = await db.query<{ id: string }>(
        `INSERT INTO fuel_record_attachments (
           attachment_type, status, storage_key, mime_type, file_size_bytes, sha256_checksum
         ) VALUES ('RECEIPT', 'PENDING', $1, $2, $3, $4)
         RETURNING id`,
        [storageKey, detectedMime, req.file.buffer.length, checksum]
      );

      res.status(201).json({
        success: true,
        message: 'Receipt uploaded successfully.',
        data: {
          receiptUploadId: inserted.rows[0]!.id,
          mimeType: detectedMime,
          fileSizeBytes: req.file.buffer.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // DriverScope: Create single fuel record
  router.post('/', validateBody(createFuelRecordSchema), async (req, res, next) => {
    try {
      const input = req.body as z.infer<typeof createFuelRecordSchema>;
      const result = await runInTx((txDb) =>
        createOrReplayFuelRecord({
          db: txDb,
          input,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        })
      );

      if (!result.replayed && result.notificationPayload) {
        void dispatchFuelEntryNotifications(db, result.notificationPayload);
      }

      res.status(result.replayed ? 200 : 201).json({
        success: true,
        message: result.replayed
          ? 'Fuel record already synchronized.'
          : 'Fuel record submitted successfully.',
        data: result.data,
      });
    } catch (err) {
      next(err);
    }
  });

  // DriverScope: Offline queue synchronization
  router.post('/sync', validateBody(syncBatchSchema), async (req, res, next) => {
    try {
      const { records } = req.body as z.infer<typeof syncBatchSchema>;
      const results: Array<{ clientTransactionId: string; status: 'SYNCED' | 'FAILED'; data?: unknown; error?: string }> = [];

      for (const item of records) {
        try {
          const outcome = await runInTx((txDb) =>
            createOrReplayFuelRecord({
              db: txDb,
              input: { ...item, submissionSource: 'OFFLINE_SYNC' },
              ipAddress: req.ip ?? null,
              userAgent: req.get('user-agent') ?? null,
            })
          );
          if (!outcome.replayed && outcome.notificationPayload) {
            void dispatchFuelEntryNotifications(db, outcome.notificationPayload);
          }
          results.push({
            clientTransactionId: item.clientTransactionId,
            status: 'SYNCED',
            data: outcome.data,
          });
        } catch (err) {
          results.push({
            clientTransactionId: item.clientTransactionId,
            status: 'FAILED',
            error: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }

      res.json({ success: true, data: results });
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Add historical/backdated fuel entry & recalculate subsequent chain
  router.post('/admin', requireAdmin, validateBody(adminCreateHistoricalSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = req.body as z.infer<typeof adminCreateHistoricalSchema>;
      const todayIst = toIstParts(new Date());
      if (input.fuelDateIso > todayIst.isoDate) {
        throw new AppError(400, 'FUTURE_DATE_NOT_ALLOWED', 'Fuel filling date cannot be in the future.');
      }

      const created = await runInTx(async (txDb) => {
        const vehicleRes = await txDb.query<{
          id: string;
          vehicle_name: string;
          assigned_driver_id: string | null;
        }>('SELECT id, vehicle_name, assigned_driver_id FROM vehicles WHERE id = $1', [input.vehicleId]);
        const vehicle = vehicleRes.rows[0];
        if (!vehicle || !vehicle.assigned_driver_id) {
          throw new AppError(400, 'INVALID_VEHICLE', 'Vehicle not found or has no assigned driver.');
        }

        const timeSql = input.fuelTimeSql.length === 5 ? `${input.fuelTimeSql}:00` : input.fuelTimeSql;
        const capturedIso = `${input.fuelDateIso}T${timeSql}+05:30`;
        const compactDate = input.fuelDateIso.replace(/-/g, '');
        const seqRes = await txDb.query<{ seq: string }>("SELECT nextval('fuel_transaction_seq')::text AS seq");
        const transactionCode = `AVM-${compactDate}-${(seqRes.rows[0]?.seq ?? '1').padStart(4, '0')}`;

        const ins = await txDb.query<{ id: string }>(
          `INSERT INTO fuel_records (
             transaction_code, client_transaction_id, vehicle_id, driver_id,
             fuel_date_ist, fuel_time_ist, captured_at, odometer_km,
             fuel_quantity_litres, fuel_amount_inr, remarks,
             submission_source, record_status, is_flagged
           ) VALUES (
             $1, $2, $3, $4,
             $5::date, $6::time, $7::timestamptz, $8,
             $9, $10, $11,
             'ONLINE', 'VERIFIED', FALSE
           ) RETURNING id`,
          [
            transactionCode,
            crypto.randomUUID(),
            vehicle.id,
            vehicle.assigned_driver_id,
            input.fuelDateIso,
            timeSql,
            new Date(capturedIso).toISOString(),
            input.odometerKm,
            input.fuelQuantityLitres,
            input.fuelAmountInr,
            input.remarks ?? null,
          ]
        );

        const recordId = ins.rows[0]!.id;
        if (input.receiptUploadId) {
          await txDb.query(
            "UPDATE fuel_record_attachments SET fuel_record_id = $1, status = 'LINKED' WHERE id = $2 AND status = 'PENDING'",
            [recordId, input.receiptUploadId]
          );
        }

        await recalculateVehicleChain(txDb, vehicle.id);

        await writeAuditLog(txDb, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'FUEL_RECORD_ADMIN_CREATED',
          entityType: 'fuel_record',
          entityId: recordId,
          newValues: input as unknown as Record<string, unknown>,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        return { id: recordId, transactionCode };
      });

      res.status(201).json({ success: true, message: 'Historical fuel entry added and recalculated.', data: created });
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Edit historical fuel entry & recalculate subsequent chain
  router.patch(
    '/:id',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(adminUpdateFuelRecordSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        const updates = req.body as z.infer<typeof adminUpdateFuelRecordSchema>;
        const todayIst = toIstParts(new Date());
        if (updates.fuelDateIso && updates.fuelDateIso > todayIst.isoDate) {
          throw new AppError(400, 'FUTURE_DATE_NOT_ALLOWED', 'Fuel filling date cannot be in the future.');
        }

        const updated = await runInTx(async (txDb) => {
          const existingRes = await txDb.query<Record<string, unknown>>(
            'SELECT *, fuel_date_ist::text, fuel_time_ist::text FROM fuel_records WHERE id = $1',
            [id]
          );
          const existing = existingRes.rows[0];
          if (!existing) {
            throw new AppError(404, 'FUEL_RECORD_NOT_FOUND', 'Fuel record not found.');
          }

          const nextDate = updates.fuelDateIso ?? String(existing.fuel_date_ist).slice(0, 10);
          const rawTime = updates.fuelTimeSql ?? String(existing.fuel_time_ist);
          const nextTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
          const nextCaptured = new Date(`${nextDate}T${nextTime}+05:30`).toISOString();

          await txDb.query(
            `UPDATE fuel_records
             SET fuel_date_ist = $1::date,
                 fuel_time_ist = $2::time,
                 captured_at = $3::timestamptz,
                 odometer_km = COALESCE($4, odometer_km),
                 fuel_quantity_litres = COALESCE($5, fuel_quantity_litres),
                 fuel_amount_inr = COALESCE($6, fuel_amount_inr),
                 remarks = CASE WHEN $7::boolean THEN $8 ELSE remarks END,
                 record_status = COALESCE($9, record_status),
                 updated_at = NOW()
             WHERE id = $10`,
            [
              nextDate,
              nextTime,
              nextCaptured,
              updates.odometerKm ?? null,
              updates.fuelQuantityLitres ?? null,
              updates.fuelAmountInr ?? null,
              updates.remarks !== undefined,
              updates.remarks ?? null,
              updates.recordStatus ?? null,
              id,
            ]
          );

          await recalculateVehicleChain(txDb, String(existing.vehicle_id));

          await writeAuditLog(txDb, {
            actorType: 'ADMIN',
            actorId: req.admin!.sub,
            actorLabel: req.admin!.username,
            action: 'FUEL_RECORD_UPDATED',
            entityType: 'fuel_record',
            entityId: id,
            previousValues: {
              fuelDateIst: existing.fuel_date_ist,
              odometerKm: existing.odometer_km,
              fuelQuantityLitres: existing.fuel_quantity_litres,
              fuelAmountInr: existing.fuel_amount_inr,
              recordStatus: existing.record_status,
            },
            newValues: updates as unknown as Record<string, unknown>,
            ipAddress: req.ip ?? null,
            userAgent: req.get('user-agent') ?? null,
          });

          const refreshed = await txDb.query('SELECT * FROM fuel_records WHERE id = $1', [id]);
          return refreshed.rows[0];
        });

        res.json({ success: true, message: 'Fuel record updated and vehicle chain recalculated.', data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  // AdminAuth: Soft-cancel fuel record & recalculate subsequent chain
  router.delete(
    '/:id',
    requireAdmin,
    validateParams(uuidParams),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };

        await runInTx(async (txDb) => {
          const existingRes = await txDb.query<{ id: string; vehicle_id: string; record_status: string }>(
            'SELECT id, vehicle_id, record_status FROM fuel_records WHERE id = $1',
            [id]
          );
          const existing = existingRes.rows[0];
          if (!existing) {
            throw new AppError(404, 'FUEL_RECORD_NOT_FOUND', 'Fuel record not found.');
          }

          await txDb.query(
            `UPDATE fuel_records
             SET record_status = 'CANCELLED',
                 is_flagged = FALSE,
                 previous_odometer_km = NULL,
                 distance_travelled_km = NULL,
                 fuel_filling_gap_days = NULL,
                 mileage_km_per_litre = NULL,
                 updated_at = NOW()
             WHERE id = $1`,
            [id]
          );

          await recalculateVehicleChain(txDb, existing.vehicle_id);

          await writeAuditLog(txDb, {
            actorType: 'ADMIN',
            actorId: req.admin!.sub,
            actorLabel: req.admin!.username,
            action: 'FUEL_RECORD_CANCELLED',
            entityType: 'fuel_record',
            entityId: id,
            previousValues: { recordStatus: existing.record_status },
            newValues: { recordStatus: 'CANCELLED' },
            ipAddress: req.ip ?? null,
            userAgent: req.get('user-agent') ?? null,
          });
        });

        res.json({ success: true, message: 'Fuel record cancelled and subsequent records recalculated.' });
      } catch (err) {
        next(err);
      }
    }
  );

  // AdminAuth: Download standard .xlsx format for bulk fuel imports
  router.get('/import-template', requireAdmin, async (_req, res, next) => {
    try {
      const buffer = await buildFuelImportTemplateBuffer(db);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Anshul_Drive_Fuel_Import_Template.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Import fuel records from uploaded .xlsx file
  router.post(
    '/import',
    requireAdmin,
    excelUpload.single('file'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'EXCEL_FILE_REQUIRED', 'Please attach an .xlsx Excel file to import.');
        }

        const summary = await runInTx((txDb) =>
          importFuelRecordsFromExcel(txDb, req.file!.buffer, {
            adminId: req.admin!.sub,
            adminLabel: req.admin!.username,
            ipAddress: req.ip ?? null,
            userAgent: req.get('user-agent') ?? null,
          })
        );

        res.status(201).json({
          success: true,
          message: `Imported ${summary.importedCount} fuel record(s).`,
          data: summary,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // DriverScope: Read-only vehicle fuel history (gated by application_settings)
  router.get('/vehicle-history/:id', validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const settings = await loadAppSettings(db);
      if (!settings.allowDriverViewVehicleHistory) {
        throw new AppError(403, 'HISTORY_DISABLED', 'Vehicle fuel history viewing is currently disabled by Admin.');
      }

      const [result, calendarConfig] = await Promise.all([
        db.query<{
          id: string;
          transaction_code: string;
          fuel_date_ist: string;
          fuel_time_ist: string;
          odometer_km: number;
          previous_odometer_km: number | null;
          distance_travelled_km: number | null;
          fuel_filling_gap_days: number | null;
          mileage_km_per_litre: string | null;
          fuel_quantity_litres: string;
          fuel_amount_inr: string;
          record_status: string;
          driver_name: string;
        }>(
          `SELECT fr.id, fr.transaction_code, fr.fuel_date_ist::text, fr.fuel_time_ist::text,
                  fr.odometer_km, fr.previous_odometer_km, fr.distance_travelled_km,
                  fr.fuel_filling_gap_days, fr.mileage_km_per_litre::text,
                  fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text,
                  fr.record_status, d.full_name AS driver_name
           FROM fuel_records fr
           JOIN drivers d ON d.id = fr.driver_id
           WHERE fr.vehicle_id = $1 AND fr.record_status <> 'CANCELLED'
           ORDER BY fr.fuel_date_ist DESC, fr.fuel_time_ist DESC, fr.captured_at DESC, fr.created_at DESC
           LIMIT 31`,
          [id]
        ),
        loadWorkingDayCalendarConfig(db),
      ]);

      const rows = result.rows.slice(0, 30);
      res.json({
        success: true,
        data: rows.map((r, idx) => {
          const prevRow = result.rows[idx + 1];
          const breakdown = prevRow
            ? computeWorkingDayGapBreakdown(prevRow.fuel_date_ist, r.fuel_date_ist, id, calendarConfig)
            : null;
          return {
            ...r,
            fuel_filling_gap_days: breakdown ? breakdown.workingDayGap : r.fuel_filling_gap_days,
            gapDays: breakdown ? breakdown.workingDayGap : r.fuel_filling_gap_days,
            gapBreakdown: breakdown,
            mileageKmPerLitre: r.mileage_km_per_litre ? Number(r.mileage_km_per_litre) : null,
            fuelDateDisplay: formatIsoDateToDisplay(r.fuel_date_ist),
            fuelTimeDisplay: formatSqlTimeToDisplay(r.fuel_time_ist),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Search, filter, sort, paginate fuel records
  router.get('/', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const offset = (page - 1) * limit;

      const conditions: string[] = [];
      const params: unknown[] = [];

      const addFilter = (sql: string, val: unknown) => {
        params.push(val);
        conditions.push(sql.replace('?', `$${params.length}`));
      };

      if (typeof req.query.vehicleId === 'string' && req.query.vehicleId) {
        addFilter('fr.vehicle_id = ?', req.query.vehicleId);
      }
      if (typeof req.query.driverId === 'string' && req.query.driverId) {
        addFilter('fr.driver_id = ?', req.query.driverId);
      }
      if (typeof req.query.fromDate === 'string' && req.query.fromDate) {
        addFilter('fr.fuel_date_ist >= ?::date', req.query.fromDate);
      }
      if (typeof req.query.toDate === 'string' && req.query.toDate) {
        addFilter('fr.fuel_date_ist <= ?::date', req.query.toDate);
      }
      if (typeof req.query.minAmount === 'string' && req.query.minAmount) {
        addFilter('fr.fuel_amount_inr >= ?::numeric', Number(req.query.minAmount));
      }
      if (typeof req.query.maxAmount === 'string' && req.query.maxAmount) {
        addFilter('fr.fuel_amount_inr <= ?::numeric', Number(req.query.maxAmount));
      }
      if (typeof req.query.minQty === 'string' && req.query.minQty) {
        addFilter('fr.fuel_quantity_litres >= ?::numeric', Number(req.query.minQty));
      }
      if (typeof req.query.maxQty === 'string' && req.query.maxQty) {
        addFilter('fr.fuel_quantity_litres <= ?::numeric', Number(req.query.maxQty));
      }
      if (typeof req.query.minOdometer === 'string' && req.query.minOdometer) {
        addFilter('fr.odometer_km >= ?::int', Number(req.query.minOdometer));
      }
      if (typeof req.query.maxOdometer === 'string' && req.query.maxOdometer) {
        addFilter('fr.odometer_km <= ?::int', Number(req.query.maxOdometer));
      }
      if (typeof req.query.recordStatus === 'string' && req.query.recordStatus) {
        addFilter('fr.record_status = ?', req.query.recordStatus);
      }
      if (req.query.isFlagged === 'true' || req.query.isFlagged === 'false') {
        addFilter('fr.is_flagged = ?', req.query.isFlagged === 'true');
      }
      if (typeof req.query.search === 'string' && req.query.search.trim()) {
        params.push(`%${req.query.search.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(fr.transaction_code ILIKE $${idx} OR v.vehicle_name ILIKE $${idx} OR d.full_name ILIKE $${idx} OR COALESCE(fr.remarks, '') ILIKE $${idx})`
        );
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const sortMap: Record<string, string> = {
        date: 'fr.fuel_date_ist DESC, fr.fuel_time_ist',
        amount: 'fr.fuel_amount_inr',
        quantity: 'fr.fuel_quantity_litres',
        odometer: 'fr.odometer_km',
      };
      const sortDir = req.query.sortOrder === 'asc' ? 'ASC' : 'DESC';
      const sortExpr =
        req.query.sortBy === 'date' || !req.query.sortBy
          ? `fr.fuel_date_ist ${sortDir}, fr.fuel_time_ist ${sortDir}, fr.captured_at ${sortDir}`
          : `${sortMap[String(req.query.sortBy)] ?? 'fr.captured_at'} ${sortDir}`;

      const countRes = await db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM fuel_records fr
         JOIN vehicles v ON v.id = fr.vehicle_id
         JOIN drivers d ON d.id = fr.driver_id
         ${where}`,
        params
      );
      const total = Number(countRes.rows[0]?.total ?? '0');

      const dataParams = [...params, limit, offset];
      const rowsRes = await db.query<{
        id: string;
        transaction_code: string;
        vehicle_id: string;
        vehicle_name: string;
        vehicle_number: string | null;
        driver_id: string;
        driver_name: string;
        fuel_date_ist: string;
        fuel_time_ist: string;
        captured_at: string;
        odometer_km: number;
        previous_odometer_km: number | null;
        distance_travelled_km: number | null;
        fuel_filling_gap_days: number | null;
        mileage_km_per_litre: string | null;
        fuel_quantity_litres: string;
        fuel_amount_inr: string;
        remarks: string | null;
        submission_source: string;
        record_status: string;
        is_flagged: boolean;
        created_at: string;
      }>(
        `SELECT fr.id, fr.transaction_code, fr.vehicle_id, v.vehicle_name, v.vehicle_number,
                fr.driver_id, d.full_name AS driver_name,
                fr.fuel_date_ist::text, fr.fuel_time_ist::text, fr.captured_at,
                fr.odometer_km, fr.previous_odometer_km, fr.distance_travelled_km,
                fr.fuel_filling_gap_days, fr.mileage_km_per_litre::text,
                fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text, fr.remarks,
                fr.submission_source, fr.record_status, fr.is_flagged, fr.created_at
         FROM fuel_records fr
         JOIN vehicles v ON v.id = fr.vehicle_id
         JOIN drivers d ON d.id = fr.driver_id
         ${where}
         ORDER BY ${sortExpr}
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
      );

      res.json({
        success: true,
        data: rowsRes.rows.map((r) => ({
          ...r,
          mileageKmPerLitre: r.mileage_km_per_litre ? Number(r.mileage_km_per_litre) : null,
          fuelDateDisplay: formatIsoDateToDisplay(r.fuel_date_ist),
          fuelTimeDisplay: formatSqlTimeToDisplay(r.fuel_time_ist),
        })),
        meta: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Full fuel record detail
  router.get('/:id', requireAdmin, validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const recordRes = await db.query<{
        id: string;
        transaction_code: string;
        client_transaction_id: string;
        vehicle_id: string;
        vehicle_name: string;
        vehicle_number: string | null;
        vehicle_category: string;
        driver_id: string;
        driver_name: string;
        driver_mobile: string | null;
        fuel_date_ist: string;
        fuel_time_ist: string;
        captured_at: string;
        odometer_km: number;
        previous_odometer_km: number | null;
        distance_travelled_km: number | null;
        fuel_filling_gap_days: number | null;
        mileage_km_per_litre: string | null;
        fuel_quantity_litres: string;
        fuel_amount_inr: string;
        remarks: string | null;
        submission_source: string;
        record_status: string;
        is_flagged: boolean;
        synced_at: string;
        created_at: string;
      }>(
        `SELECT fr.*, v.vehicle_name, v.vehicle_number, v.vehicle_category,
                d.full_name AS driver_name, d.mobile_number AS driver_mobile,
                fr.fuel_date_ist::text, fr.fuel_time_ist::text, fr.mileage_km_per_litre::text
         FROM fuel_records fr
         JOIN vehicles v ON v.id = fr.vehicle_id
         JOIN drivers d ON d.id = fr.driver_id
         WHERE fr.id = $1`,
        [id]
      );

      const record = recordRes.rows[0];
      if (!record) {
        throw new AppError(404, 'FUEL_RECORD_NOT_FOUND', 'Fuel record not found.');
      }

      const [attachmentsRes, flagsRes, auditRes, prevEntryRes, calendarConfig] = await Promise.all([
        db.query(
          'SELECT id, attachment_type, mime_type, file_size_bytes, uploaded_at FROM fuel_record_attachments WHERE fuel_record_id = $1',
          [id]
        ),
        db.query(
          'SELECT id, rule_code, display_label, description, resolution_status, review_remarks, reviewed_at, created_at FROM anomaly_flags WHERE fuel_record_id = $1 ORDER BY created_at DESC',
          [id]
        ),
        db.query(
          `SELECT id, actor_type, actor_label, action, previous_values, new_values, created_at
           FROM audit_logs
           WHERE entity_type = 'fuel_record' AND entity_id = $1
           ORDER BY created_at DESC`,
          [id]
        ),
        db.query<{ fuel_date_ist: string }>(
          `SELECT fuel_date_ist::text
           FROM fuel_records
           WHERE vehicle_id = $1
             AND record_status <> 'CANCELLED'
             AND id <> $2
             AND (fuel_date_ist, fuel_time_ist, captured_at, created_at) < ($3::date, $4::time, $5::timestamptz, $6::timestamptz)
           ORDER BY fuel_date_ist DESC, fuel_time_ist DESC, captured_at DESC, created_at DESC
           LIMIT 1`,
          [record.vehicle_id, record.id, record.fuel_date_ist, record.fuel_time_ist, record.captured_at, record.created_at]
        ),
        loadWorkingDayCalendarConfig(db),
      ]);

      const gapBreakdown =
        record.record_status !== 'CANCELLED' && prevEntryRes.rows[0]
          ? computeWorkingDayGapBreakdown(
              prevEntryRes.rows[0].fuel_date_ist,
              record.fuel_date_ist,
              record.vehicle_id,
              calendarConfig
            )
          : null;

      res.json({
        success: true,
        data: {
          ...record,
          fuel_filling_gap_days: gapBreakdown ? gapBreakdown.workingDayGap : record.fuel_filling_gap_days,
          gapDays: gapBreakdown ? gapBreakdown.workingDayGap : record.fuel_filling_gap_days,
          gapBreakdown,
          mileageKmPerLitre: record.mileage_km_per_litre ? Number(record.mileage_km_per_litre) : null,
          fuelDateDisplay: formatIsoDateToDisplay(record.fuel_date_ist),
          fuelTimeDisplay: formatSqlTimeToDisplay(record.fuel_time_ist),
          attachments: attachmentsRes.rows,
          anomalyFlags: flagsRes.rows,
          auditHistory: auditRes.rows,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // AdminAuth: Protected receipt image streaming
  router.get('/:id/receipt', requireAdmin, validateParams(uuidParams), async (_req, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const attRes = await db.query<{ storage_key: string; mime_type: string }>(
        `SELECT storage_key, mime_type
         FROM fuel_record_attachments
         WHERE fuel_record_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [id]
      );

      const attachment = attRes.rows[0];
      if (!attachment) {
        throw new AppError(404, 'RECEIPT_NOT_FOUND', 'No receipt attachment found for this record.');
      }

      const file = await storage.download(attachment.storage_key);
      res.setHeader('Content-Type', attachment.mime_type || file.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
