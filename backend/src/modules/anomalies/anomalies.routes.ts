import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { formatIsoDateToDisplay, formatSqlTimeToDisplay } from '../../shared/utils/istDate.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';

const flagParams = z.object({ flagId: z.string().uuid() });

const reviewSchema = z.object({
  resolutionStatus: z.enum(['REVIEWED', 'RESOLVED', 'DISMISSED']),
  reviewRemarks: z.string().trim().max(1000).optional(),
});

export function createAnomaliesRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.get('/', requireAdmin, async (req, res, next) => {
    try {
      const resolutionStatus =
        typeof req.query.resolutionStatus === 'string' ? req.query.resolutionStatus : undefined;
      const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : undefined;
      const displayLabel = typeof req.query.displayLabel === 'string' ? req.query.displayLabel : undefined;

      const conditions: string[] = [];
      const params: unknown[] = [];
      if (resolutionStatus) {
        params.push(resolutionStatus);
        conditions.push(`af.resolution_status = $${params.length}`);
      }
      if (vehicleId) {
        params.push(vehicleId);
        conditions.push(`fr.vehicle_id = $${params.length}`);
      }
      if (displayLabel) {
        params.push(displayLabel);
        conditions.push(`af.display_label = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query<{
        id: string;
        fuel_record_id: string;
        rule_code: string;
        display_label: string;
        description: string;
        resolution_status: string;
        review_remarks: string | null;
        reviewed_at: string | null;
        created_at: string;
        transaction_code: string;
        fuel_date_ist: string;
        fuel_time_ist: string;
        odometer_km: number;
        fuel_quantity_litres: string;
        fuel_amount_inr: string;
        vehicle_id: string;
        vehicle_name: string;
        driver_id: string;
        driver_name: string;
      }>(
        `SELECT af.id, af.fuel_record_id, af.rule_code, af.display_label, af.description,
                af.resolution_status, af.review_remarks, af.reviewed_at, af.created_at,
                fr.transaction_code, fr.fuel_date_ist::text, fr.fuel_time_ist::text,
                fr.odometer_km, fr.fuel_quantity_litres::text, fr.fuel_amount_inr::text,
                fr.vehicle_id, v.vehicle_name, fr.driver_id, d.full_name AS driver_name
         FROM anomaly_flags af
         JOIN fuel_records fr ON fr.id = af.fuel_record_id
         JOIN vehicles v ON v.id = fr.vehicle_id
         JOIN drivers d ON d.id = fr.driver_id
         ${where}
         ORDER BY CASE WHEN af.resolution_status = 'OPEN' THEN 0 ELSE 1 END, af.created_at DESC
         LIMIT 200`,
        params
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

  router.patch(
    '/:flagId/review',
    requireAdmin,
    validateParams(flagParams),
    validateBody(reviewSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { flagId } = res.locals.validatedParams as { flagId: string };
        const { resolutionStatus, reviewRemarks } = req.body as z.infer<typeof reviewSchema>;

        const existingRes = await db.query<{
          id: string;
          fuel_record_id: string;
          resolution_status: string;
          review_remarks: string | null;
        }>('SELECT id, fuel_record_id, resolution_status, review_remarks FROM anomaly_flags WHERE id = $1', [
          flagId,
        ]);
        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'ANOMALY_NOT_FOUND', 'Anomaly flag not found.');
        }

        const updatedRes = await db.query(
          `UPDATE anomaly_flags
           SET resolution_status = $1,
               review_remarks = COALESCE($2, review_remarks),
               reviewed_by = $3,
               reviewed_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [resolutionStatus, reviewRemarks ?? null, req.admin!.sub, flagId]
        );

        // Recompute parent fuel_records.is_flagged based on remaining OPEN flags
        const openCountRes = await db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count
           FROM anomaly_flags
           WHERE fuel_record_id = $1 AND resolution_status = 'OPEN'`,
          [existing.fuel_record_id]
        );
        const remainingOpen = Number(openCountRes.rows[0]?.count ?? '0');

        await db.query(
          `UPDATE fuel_records
           SET is_flagged = $1,
               record_status = CASE WHEN $1 = FALSE AND record_status = 'UNDER_REVIEW' THEN 'VERIFIED' ELSE record_status END,
               updated_at = NOW()
           WHERE id = $2`,
          [remainingOpen > 0, existing.fuel_record_id]
        );

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: req.admin!.sub,
          actorLabel: req.admin!.username,
          action: 'ANOMALY_REVIEWED',
          entityType: 'anomaly_flag',
          entityId: flagId,
          previousValues: {
            resolutionStatus: existing.resolution_status,
            reviewRemarks: existing.review_remarks,
          },
          newValues: { resolutionStatus, reviewRemarks: reviewRemarks ?? null },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        res.json({ success: true, message: 'Anomaly review saved.', data: updatedRes.rows[0] });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
