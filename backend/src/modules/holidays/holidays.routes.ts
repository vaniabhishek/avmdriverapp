import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, toIstParts } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const uuidParams = z.object({ id: z.string().uuid() });

const createHolidaySchema = z
  .object({
    holidayDate: z.string().regex(isoDateRegex, 'Holiday date must be YYYY-MM-DD.'),
    title: z.string().trim().min(2).max(120),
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
  title: string;
  title_hi: string | null;
  reason: string | null;
  is_active: boolean;
  created_at?: string;
}

export async function findActiveHolidayForDate(
  db: DbClient,
  isoDate: string
): Promise<HolidayRecord | null> {
  const res = await db.query<HolidayRecord>(
    `SELECT id, holiday_date::text AS holiday_date, title, title_hi, reason, is_active
     FROM holidays
     WHERE holiday_date = $1::date AND is_active = TRUE
     LIMIT 1`,
    [isoDate]
  );
  return res.rows[0] ?? null;
}

export function createHolidaysRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  // Public read: active holidays (used by driver & admin calendar highlighting)
  router.get('/', async (req, res, next) => {
    try {
      const month = req.query.month ? Number(req.query.month) : null;
      const year = req.query.year ? Number(req.query.year) : null;

      let query = `SELECT id, holiday_date::text AS holiday_date, title, title_hi, reason, is_active, created_at
                   FROM holidays
                   WHERE is_active = TRUE`;
      const params: unknown[] = [];
      if (month && year && month >= 1 && month <= 12) {
        const startIso = `${year}-${String(month).padStart(2, '0')}-01`;
        const nextMonth = month === 12 ? 1 : month + 1;
        const nextYear = month === 12 ? year + 1 : year;
        const endIso = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
        params.push(startIso, endIso);
        query += ` AND holiday_date >= $1::date AND holiday_date < $2::date`;
      }
      query += ' ORDER BY holiday_date ASC';

      const result = await db.query<HolidayRecord>(query, params);
      const todayIso = toIstParts(new Date()).isoDate;
      const rows = result.rows.map((r) => ({
        ...r,
        holidayDateDisplay: formatIsoDateToDisplay(r.holiday_date),
        isToday: r.holiday_date === todayIso,
      }));

      res.json({
        success: true,
        data: rows,
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Block a specific date as holiday
  router.post('/', requireAdmin, validateBody(createHolidaySchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = req.body as z.infer<typeof createHolidaySchema>;
      const upserted = await db.query<HolidayRecord>(
        `INSERT INTO holidays (holiday_date, title, title_hi, reason, is_active, created_by)
         VALUES ($1::date, $2, $3, $4, TRUE, $5)
         ON CONFLICT (holiday_date) DO UPDATE
         SET title = EXCLUDED.title,
             title_hi = EXCLUDED.title_hi,
             reason = EXCLUDED.reason,
             is_active = TRUE,
             created_by = EXCLUDED.created_by,
             updated_at = NOW()
         RETURNING id, holiday_date::text AS holiday_date, title, title_hi, reason, is_active`,
        [body.holidayDate, body.title, body.titleHi ?? null, body.reason ?? null, req.admin!.sub]
      );

      const holiday = upserted.rows[0]!;
      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'HOLIDAY_BLOCKED',
        entityType: 'holiday',
        entityId: holiday.id,
        newValues: holiday as unknown as Record<string, unknown>,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(201).json({
        success: true,
        message: 'Holiday blocked successfully.',
        data: {
          ...holiday,
          holidayDateDisplay: formatIsoDateToDisplay(holiday.holiday_date),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Block all Sundays for a chosen month/year in one tap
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
            `INSERT INTO holidays (holiday_date, title, title_hi, reason, is_active, created_by)
             VALUES ($1::date, $2, $3, 'Weekly off', TRUE, $4)
             ON CONFLICT (holiday_date) DO UPDATE
             SET is_active = TRUE,
                 updated_at = NOW()
             RETURNING id, holiday_date::text AS holiday_date, title, title_hi, reason, is_active`,
            [iso, title, titleHi, req.admin!.sub]
          );
          if (r.rows[0]) inserted.push(r.rows[0]);
        }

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

  // Admin: Unblock / remove holiday date
  router.delete('/:id', requireAdmin, validateParams(uuidParams), async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await db.query<HolidayRecord>(
        `UPDATE holidays
         SET is_active = FALSE, updated_at = NOW()
         WHERE id = $1 AND is_active = TRUE
         RETURNING id, holiday_date::text AS holiday_date, title`,
        [id]
      );
      if (!deleted.rows[0]) {
        throw new AppError(404, 'HOLIDAY_NOT_FOUND', 'Holiday record not found.');
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'HOLIDAY_UNBLOCKED',
        entityType: 'holiday',
        entityId: id,
        previousValues: deleted.rows[0] as unknown as Record<string, unknown>,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.json({ success: true, message: 'Holiday unblocked.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
