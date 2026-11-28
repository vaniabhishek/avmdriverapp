import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../../middleware/validate.middleware.js';
import {
  formatNotificationMessage,
  type FuelNotificationPayload,
} from './notifications.service.js';

const registerTokenSchema = z.object({
  fcmToken: z.string().min(10).max(512),
  platform: z.string().max(20).default('android'),
  preferredLanguage: z.enum(['en', 'hi']).default('en'),
});

const unregisterTokenSchema = z.object({
  fcmToken: z.string().min(10).max(512),
});

const languageSchema = z.object({
  fcmToken: z.string().min(10).max(512).optional(),
  preferredLanguage: z.enum(['en', 'hi']),
});

const idParams = z.object({ id: z.string().uuid() });

export function createNotificationsRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.post(
    '/register-token',
    requireAdmin,
    validateBody(registerTokenSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { fcmToken, platform, preferredLanguage } = req.body as z.infer<typeof registerTokenSchema>;

        const sessionRes = await db.query<{ id: string }>(
          'SELECT id FROM admin_sessions WHERE token_jti = $1',
          [req.admin!.jti]
        );
        const sessionId = sessionRes.rows[0]?.id ?? null;

        await db.query(
          `INSERT INTO admin_device_tokens (
             admin_user_id, session_id, fcm_token, platform, preferred_language, is_active, last_seen_at, updated_at
           ) VALUES ($1, $2, $3, $4, $5, TRUE, NOW(), NOW())
           ON CONFLICT (fcm_token) DO UPDATE SET
             admin_user_id = EXCLUDED.admin_user_id,
             session_id = EXCLUDED.session_id,
             preferred_language = EXCLUDED.preferred_language,
             is_active = TRUE,
             last_seen_at = NOW(),
             updated_at = NOW()`,
          [req.admin!.sub, sessionId, fcmToken, platform, preferredLanguage]
        );

        res.json({ success: true, message: 'Device token registered.' });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/unregister-token',
    requireAdmin,
    validateBody(unregisterTokenSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { fcmToken } = req.body as z.infer<typeof unregisterTokenSchema>;
        await db.query(
          'UPDATE admin_device_tokens SET is_active = FALSE, updated_at = NOW() WHERE fcm_token = $1 AND admin_user_id = $2',
          [fcmToken, req.admin!.sub]
        );
        res.json({ success: true, message: 'Device token deactivated.' });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/language',
    requireAdmin,
    validateBody(languageSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { fcmToken, preferredLanguage } = req.body as z.infer<typeof languageSchema>;
        if (fcmToken) {
          await db.query(
            'UPDATE admin_device_tokens SET preferred_language = $1, updated_at = NOW() WHERE fcm_token = $2 AND admin_user_id = $3',
            [preferredLanguage, fcmToken, req.admin!.sub]
          );
        } else {
          await db.query(
            'UPDATE admin_device_tokens SET preferred_language = $1, updated_at = NOW() WHERE admin_user_id = $2 AND is_active = TRUE',
            [preferredLanguage, req.admin!.sub]
          );
        }
        res.json({ success: true, message: 'Notification language updated.' });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const lang = req.query.lang === 'hi' ? 'hi' : 'en';
      const [listRes, unreadRes] = await Promise.all([
        db.query<{
          id: string;
          fuel_record_id: string;
          vehicle_id: string;
          notification_type: 'FUEL_ENTRY' | 'ANOMALY_ALERT';
          payload_json: FuelNotificationPayload;
          is_read: boolean;
          read_at: string | null;
          created_at: string;
        }>(
          `SELECT id, fuel_record_id, vehicle_id, notification_type, payload_json, is_read, read_at, created_at
           FROM admin_notifications
           WHERE admin_user_id = $1 AND is_cleared = FALSE
           ORDER BY created_at DESC
           LIMIT 100`,
          [req.admin!.sub]
        ),
        db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count
           FROM admin_notifications
           WHERE admin_user_id = $1 AND is_cleared = FALSE AND is_read = FALSE`,
          [req.admin!.sub]
        ),
      ]);

      res.json({
        success: true,
        data: {
          unreadCount: Number(unreadRes.rows[0]?.count ?? '0'),
          items: listRes.rows.map((row) => {
            const msg = formatNotificationMessage(row.payload_json, row.notification_type, lang);
            return {
              id: row.id,
              fuelRecordId: row.fuel_record_id,
              vehicleId: row.vehicle_id,
              notificationType: row.notification_type,
              title: msg.title,
              body: msg.body,
              payload: row.payload_json,
              isRead: row.is_read,
              readAt: row.read_at,
              createdAt: row.created_at,
            };
          }),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/read', requireAdmin, validateParams(idParams), async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = res.locals.validatedParams as { id: string };
      await db.query(
        `UPDATE admin_notifications
         SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
         WHERE id = $1 AND admin_user_id = $2`,
        [id, req.admin!.sub]
      );
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/read-all', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      await db.query(
        `UPDATE admin_notifications
         SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
         WHERE admin_user_id = $1 AND is_cleared = FALSE AND is_read = FALSE`,
        [req.admin!.sub]
      );
      res.json({ success: true, message: 'All notifications marked as read.' });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/clear', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      // Soft-clears notification inbox only; never deletes fuel_records
      await db.query(
        `UPDATE admin_notifications
         SET is_cleared = TRUE, is_read = TRUE, read_at = COALESCE(read_at, NOW())
         WHERE admin_user_id = $1 AND is_cleared = FALSE`,
        [req.admin!.sub]
      );
      res.json({ success: true, message: 'Notification history cleared.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
