import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, toIstParts } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { recalculateAllVehiclesChains, recalculateVehicleChain } from '../fuel-records/fuelCalculation.service.js';
import { loadAppSettings } from '../settings/settings.routes.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const uuidParams = z.object({ id: z.string().uuid() });

const dayTypeEnum = z.enum(['HOLIDAY', 'WORKING_DAY']);
const categoryEnum = z.enum([
  'FESTIVAL',
  'GOVERNMENT',
  'VACATION',
  'SPECIAL',
  'WEEKLY_OVERRIDE',
  'OTHER',
]);

const createHolidaySchema = z
  .object({
    holidayDate: z.string().regex(isoDateRegex, 'Holiday date must be YYYY-MM-DD.'),
    endDate: z.string().regex(isoDateRegex, 'End date must be YYYY-MM-DD.').optional(),
    dayType: dayTypeEnum.default('HOLIDAY'),
    holidayCategory: categoryEnum.default('SPECIAL'),
    vehicleId: z.string().uuid().nullable().optional(),
    blockDriverEntry: z.boolean().optional(),
    title: z.string().trim().min(2).max(120),
    titleHi: z.string().trim().max(120).nullable().optional(),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const updateHolidaySchema = z
  .object({
    dayType: dayTypeEnum.optional(),
    holidayCategory: categoryEnum.optional(),
    blockDriverEntry: z.boolean().optional(),
    title: z.string().trim().min(2).max(120).optional(),
    titleHi: z.string().trim().max(120).nullable().optional(),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const blockSundaysSchema = z
  .object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2024).max(2100),
    title: z.string().trim().min(2).max(120).default('Sunday Weekly Off'),
    titleHi: z.string().trim().max(120).default('रविवार साप्ताहिक अवकाश'),
  })
  .strict();

export interface HolidayRecord {
  id: string;
  holiday_date: string;
  day_type: 'HOLIDAY' | 'WORKING_DAY';
  holiday_category: string;
  vehicle_id: string | null;
  vehicle_name?: string | null;
  block_driver_entry: boolean;
  title: string;
  title_hi: string | null;
  reason: string | null;
  is_active: boolean;
  created_at?: string;
}

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Checks whether driver fuel submission is explicitly blocked for `(isoDate, vehicleId)`.
 * Recurring Sundays do NOT block driver submission by default; only active HOLIDAY rows
 * with block_driver_entry = TRUE (unless overridden by a vehicle-specific WORKING_DAY).
 */
export async function findActiveBlockingHolidayForDate(
  db: DbClient,
  isoDate: string,
  vehicleId?: string | null
): Promise<HolidayRecord | null> {
  if (vehicleId) {
    const vehicleRes = await db.query<HolidayRecord>(
      `SELECT h.id, h.holiday_date::text AS holiday_date, h.day_type, h.holiday_category,
              h.vehicle_id, h.block_driver_entry, h.title, h.title_hi, h.reason, h.is_active
       FROM holidays h
       WHERE h.holiday_date = $1::date
         AND h.is_active = TRUE
         AND h.vehicle_id = $2
       LIMIT 1`,
      [isoDate, vehicleId]
    );
    const vehicleEntry = vehicleRes.rows[0];
    if (vehicleEntry) {
      if (vehicleEntry.day_type === 'WORKING_DAY') return null;
      return vehicleEntry.block_driver_entry ? vehicleEntry : null;
    }
  }

  const globalRes = await db.query<HolidayRecord>(
    `SELECT h.id, h.holiday_date::text AS holiday_date, h.day_type, h.holiday_category,
            h.vehicle_id, h.block_driver_entry, h.title, h.title_hi, h.reason, h.is_active
     FROM holidays h
     WHERE h.holiday_date = $1::date
       AND h.is_active = TRUE
       AND h.vehicle_id IS NULL
       AND h.day_type = 'HOLIDAY'
       AND h.block_driver_entry = TRUE
     LIMIT 1`,
    [isoDate]
  );
  return globalRes.rows[0] ?? null;
}

function enumerateDateRangeInclusive(startIso: string, endIso?: string): string[] {
  const end = endIso ?? startIso;
  if (end < startIso) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'End date cannot be earlier than start date.');
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const startMs = Date.UTC(sy!, sm! - 1, sd!);
  const endMs = Date.UTC(ey!, em! - 1, ed!);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const count = Math.round((endMs - startMs) / DAY_MS) + 1;
  if (count > 120) {
    throw new AppError(400, 'DATE_RANGE_TOO_LARGE', 'Maximum 120 days per single range.');
  }
  const dates: string[] = [];
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const d = new Date(ms);
    dates.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    );
  }
  return dates;
}

export function createHolidaysRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  // Public read: active calendar entries + weekly-off configuration
  router.get('/', async (req, res, next) => {
    try {
      const month = req.query.month ? Number(req.query.month) : null;
      const year = req.query.year ? Number(req.query.year) : null;

      let query = `SELECT h.id, h.holiday_date::text AS holiday_date, h.day_type, h.holiday_category,
                          h.vehicle_id, v.vehicle_name, h.block_driver_entry,
                          h.title, h.title_hi, h.reason, h.is_active, h.created_at
                   FROM holidays h
                   LEFT JOIN vehicles v ON v.id = h.vehicle_id
                   WHERE h.is_active = TRUE`;
      const params: unknown[] = [];
      if (month && year && month >= 1 && month <= 12) {
        const startIso = `${year}-${String(month).padStart(2, '0')}-01`;
        const nextMonth = month === 12 ? 1 : month + 1;
        const nextYear = month === 12 ? year + 1 : year;
        const endIso = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
        params.push(startIso, endIso);
        query += ` AND h.holiday_date >= $1::date AND h.holiday_date < $2::date`;
      }
      query += ' ORDER BY h.holiday_date ASC, v.display_order ASC NULLS FIRST';

      const [result, settings] = await Promise.all([
        db.query<HolidayRecord>(query, params),
        loadAppSettings(db),
      ]);
      const todayIso = toIstParts(new Date()).isoDate;
      const rows = result.rows.map((r) => ({
        ...r,
        holidayDateDisplay: formatIsoDateToDisplay(r.holiday_date),
        isToday: r.holiday_date === todayIso,
      }));

      res.json({
        success: true,
        data: rows,
        meta: {
          weeklyHolidayWeekdays: settings.weeklyHolidayWeekdays,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Add single holiday, vacation range, Sunday working override, or vehicle-specific exception
  router.post('/', requireAdmin, validateBody(createHolidaySchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = req.body as z.infer<typeof createHolidaySchema>;
      const dates = enumerateDateRangeInclusive(body.holidayDate, body.endDate);
      const vehicleId = body.vehicleId ?? null;
      const blockDriverEntry =
        body.dayType === 'WORKING_DAY' ? false : (body.blockDriverEntry ?? true);

      const savedRows: HolidayRecord[] = [];
      for (const isoDate of dates) {
        const upserted = await db.query<HolidayRecord>(
          `INSERT INTO holidays (
             holiday_date, day_type, holiday_category, vehicle_id,
             block_driver_entry, title, title_hi, reason, is_active, created_by
           ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, TRUE, $9)
           ON CONFLICT (holiday_date, COALESCE(vehicle_id, '${ZERO_UUID}'::uuid)) DO UPDATE
           SET day_type = EXCLUDED.day_type,
               holiday_category = EXCLUDED.holiday_category,
               block_driver_entry = EXCLUDED.block_driver_entry,
               title = EXCLUDED.title,
               title_hi = EXCLUDED.title_hi,
               reason = EXCLUDED.reason,
               is_active = TRUE,
               created_by = EXCLUDED.created_by,
               updated_at = NOW()
           RETURNING id, holiday_date::text AS holiday_date, day_type, holiday_category,
                     vehicle_id, block_driver_entry, title, title_hi, reason, is_active`,
          [
            isoDate,
            body.dayType,
            body.holidayCategory,
            vehicleId,
            blockDriverEntry,
            body.title,
            body.titleHi ?? null,
            body.reason ?? null,
            req.admin!.sub,
          ]
        );
        if (upserted.rows[0]) savedRows.push(upserted.rows[0]);
      }

      if (vehicleId) {
        await recalculateVehicleChain(db, vehicleId);
      } else {
        await recalculateAllVehiclesChains(db);
      }

      const first = savedRows[0]!;
      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: body.dayType === 'WORKING_DAY' ? 'WORKING_DAY_OVERRIDE_SET' : 'HOLIDAY_BLOCKED',
        entityType: 'holiday',
        entityId: first.id,
        newValues: { ...body, count: savedRows.length },
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(201).json({
        success: true,
        message: `${savedRows.length} calendar date(s) updated & vehicle gaps synchronized.`,
        data: {
          ...first,
          holidayDateDisplay: formatIsoDateToDisplay(first.holiday_date),
          updatedCount: savedRows.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Update an existing holiday (e.g. flip HOLIDAY <-> WORKING_DAY or update category)
  router.patch(
    '/:id',
    requireAdmin,
    validateParams(uuidParams),
    validateBody(updateHolidaySchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { id } = res.locals.validatedParams as { id: string };
        const body = req.body as z.infer<typeof updateHolidaySchema>;

        const existingRes = await db.query<HolidayRecord>(
          'SELECT id, holiday_date::text AS holiday_date, day_type, holiday_category, vehicle_id, block_driver_entry, title, title_hi, reason, is_active FROM holidays WHERE id = $1 AND is_active = TRUE',
          [id]
        );
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'HOLIDAY_NOT_FOUND', 'Calendar entry not found.');
        }

        const nextDayType = body.dayType ?? existing.day_type;
        const nextBlockDriver =
          nextDayType === 'WORKING_DAY'
            ? false
            : (body.blockDriverEntry ?? existing.block_driver_entry);

        const updatedRes = await db.query<HolidayRecord>(
          `UPDATE holidays
           SET day_type = $1,
               holiday_category = COALESCE($2, holiday_category),
               block_driver_entry = $3,
               title = COALESCE($4, title),
               title_hi = CASE WHEN $5::boolean THEN $6 ELSE title_hi END,
               reason = CASE WHEN $7::boolean THEN $8 ELSE reason END,
               updated_at = NOW()
           WHERE id = $9
           RETURNING id, holiday_date::text AS holiday_date, day_type, holiday_category,
                     vehicle_id, block_driver_entry, title, title_hi, reason, is_active`,
          [
            nextDayType,
            body.holidayCategory ?? null,
            nextBlockDriver,
            body.title ?? null,
            body.titleHi !== undefined,
            body.titleHi ?? null,
            body.reason !== undefined,
            body.reason ?? null,
            id,
          ]
        );

        const updated = updatedRes.rows[0]!;
        if (updated.vehicle_id) {
          await recalculateVehicleChain(db, updated.vehicle_id);
        } else {
          await recalculateAllVehiclesChains(db);
        }

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'HOLIDAY_UPDATED',
          entityType: 'holiday',
          entityId: id,
          previousValues: existing as unknown as Record<string, unknown>,
          newValues: updated as unknown as Record<string, unknown>,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({
          success: true,
          message: 'Calendar entry updated & vehicle gaps synchronized.',
          data: {
            ...updated,
            holidayDateDisplay: formatIsoDateToDisplay(updated.holiday_date),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Kept for API backwards-compatibility (no UI trigger calls this by default)
  router.post(
    '/block-sundays',
    requireAdmin,
    validateBody(blockSundaysSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { month, year, title, titleHi } = req.body as z.infer<typeof blockSundaysSchema>;
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const sundayDates: string[] = [];
        for (let day = 1; day <= daysInMonth; day++) {
          const d = new Date(Date.UTC(year, month - 1, day));
          if (d.getUTCDay() === 0) {
            sundayDates.push(
              `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
            );
          }
        }

        const inserted: HolidayRecord[] = [];
        for (const iso of sundayDates) {
          const r = await db.query<HolidayRecord>(
            `INSERT INTO holidays (
               holiday_date, day_type, holiday_category, vehicle_id,
               block_driver_entry, title, title_hi, reason, is_active, created_by
             ) VALUES ($1::date, 'HOLIDAY', 'WEEKLY_OVERRIDE', NULL, TRUE, $2, $3, 'Explicitly blocked Sunday', TRUE, $4)
             ON CONFLICT (holiday_date, COALESCE(vehicle_id, '${ZERO_UUID}'::uuid)) DO UPDATE
             SET is_active = TRUE,
                 day_type = 'HOLIDAY',
                 block_driver_entry = TRUE,
                 updated_at = NOW()
             RETURNING id, holiday_date::text AS holiday_date, day_type, holiday_category,
                       vehicle_id, block_driver_entry, title, title_hi, reason, is_active`,
            [iso, title, titleHi, req.admin!.sub]
          );
          if (r.rows[0]) inserted.push(r.rows[0]);
        }

        await recalculateAllVehiclesChains(db);

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'HOLIDAY_SUNDAYS_BLOCKED',
          entityType: 'holiday',
          entityId: `${year}-${String(month).padStart(2, '0')}`,
          newValues: { count: inserted.length, dates: sundayDates },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.status(201).json({
          success: true,
          message: `Blocked ${inserted.length} Sunday(s).`,
          data: inserted,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Admin: Remove holiday/override and dynamically synchronize gaps
  router.delete('/:id', requireAdmin, validateParams(uuidParams), async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await db.query<HolidayRecord>(
        `UPDATE holidays
         SET is_active = FALSE, updated_at = NOW()
         WHERE id = $1 AND is_active = TRUE
         RETURNING id, holiday_date::text AS holiday_date, vehicle_id, title`,
        [id]
      );
      const removed = deleted.rows[0];
      if (!removed) {
        throw new AppError(404, 'HOLIDAY_NOT_FOUND', 'Holiday record not found.');
      }

      if (removed.vehicle_id) {
        await recalculateVehicleChain(db, removed.vehicle_id);
      } else {
        await recalculateAllVehiclesChains(db);
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'HOLIDAY_UNBLOCKED',
        entityType: 'holiday',
        entityId: id,
        previousValues: removed as unknown as Record<string, unknown>,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.json({ success: true, message: 'Holiday removed & vehicle gaps synchronized.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
