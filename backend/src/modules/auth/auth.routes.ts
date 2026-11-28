import crypto from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env.js';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { adminLoginRateLimiter } from '../../middleware/rateLimit.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { hashAccessKey, verifyAccessKey } from '../../shared/utils/crypto.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';

const loginSchema = z.object({
  username: z.string().trim().min(2).max(60).default('admin'),
  accessKey: z.string().min(4).max(128),
  deviceInfo: z.string().max(255).optional(),
});

const changeKeySchema = z.object({
  currentAccessKey: z.string().min(4).max(128),
  newAccessKey: z.string().min(8).max(128),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export function createAuthRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.post('/admin/login', adminLoginRateLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const { username, accessKey, deviceInfo } = req.body as z.infer<typeof loginSchema>;
      const userResult = await db.query<{
        id: string;
        username: string;
        display_name: string;
        access_key_hash: string;
        role: 'SUPER_ADMIN' | 'ADMIN';
        is_active: boolean;
        failed_login_attempts: number;
        locked_until: string | null;
      }>(
        `SELECT id, username, display_name, access_key_hash, role, is_active, failed_login_attempts, locked_until
         FROM admin_users
         WHERE username = $1`,
        [username]
      );

      const user = userResult.rows[0];
      if (!user || !user.is_active) {
        await writeAuditLog(db, {
          actorType: 'SYSTEM',
          actorLabel: username,
          action: 'ADMIN_LOGIN_FAILED',
          entityType: 'admin_user',
          newValues: { reason: 'Unknown or inactive username' },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid Admin Access Key.');
      }

      if (user.locked_until && new Date(user.locked_until) > new Date()) {
        throw new AppError(
          429,
          'ACCOUNT_LOCKED',
          'Too many failed login attempts. Admin access is temporarily locked for 15 minutes.'
        );
      }

      const valid = await verifyAccessKey(accessKey, user.access_key_hash);
      if (!valid) {
        const nextAttempts = user.failed_login_attempts + 1;
        const lockUntil =
          nextAttempts >= MAX_FAILED_ATTEMPTS
            ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
            : null;

        await db.query(
          `UPDATE admin_users
           SET failed_login_attempts = $1, locked_until = $2, updated_at = NOW()
           WHERE id = $3`,
          [nextAttempts, lockUntil, user.id]
        );

        await writeAuditLog(db, {
          actorType: 'ADMIN',
          actorId: user.id,
          actorLabel: user.username,
          action: 'ADMIN_LOGIN_FAILED',
          entityType: 'admin_user',
          entityId: user.id,
          newValues: { failedAttempts: nextAttempts, lockedUntil: lockUntil },
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });

        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid Admin Access Key.');
      }

      const tokenJti = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + env.JWT_EXPIRES_IN_HOURS * 60 * 60 * 1000);

      await db.query(
        `UPDATE admin_users
         SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [user.id]
      );

      await db.query(
        `INSERT INTO admin_sessions (admin_user_id, token_jti, device_info, ip_address, expires_at)
         VALUES ($1, $2, $3, $4::inet, $5)`,
        [user.id, tokenJti, deviceInfo ?? null, req.ip ?? null, expiresAt.toISOString()]
      );

      const token = jwt.sign(
        {
          sub: user.id,
          jti: tokenJti,
          username: user.username,
          displayName: user.display_name,
          role: user.role,
        },
        env.JWT_SECRET,
        { expiresIn: `${env.JWT_EXPIRES_IN_HOURS}h` }
      );

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: user.id,
        actorLabel: user.username,
        action: 'ADMIN_LOGIN_SUCCESS',
        entityType: 'admin_user',
        entityId: user.id,
        newValues: { deviceInfo: deviceInfo ?? null },
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.json({
        success: true,
        message: 'Admin login successful.',
        data: {
          token,
          expiresAt: expiresAt.toISOString(),
          admin: {
            id: user.id,
            username: user.username,
            displayName: user.display_name,
            role: user.role,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/session', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({
      success: true,
      data: {
        id: req.admin!.sub,
        username: req.admin!.username,
        displayName: req.admin!.displayName,
        role: req.admin!.role,
      },
    });
  });

  router.post('/admin/logout', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const sessionRes = await db.query<{ id: string }>(
        `UPDATE admin_sessions SET revoked_at = NOW()
         WHERE token_jti = $1 AND revoked_at IS NULL
         RETURNING id`,
        [req.admin!.jti]
      );
      if (sessionRes.rows[0]) {
        await db.query(
          'UPDATE admin_device_tokens SET is_active = FALSE, updated_at = NOW() WHERE session_id = $1',
          [sessionRes.rows[0].id]
        );
      }
      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'ADMIN_LOGOUT',
        entityType: 'admin_session',
        entityId: req.admin!.jti,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });
      res.json({ success: true, message: 'Logged out successfully.' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/change-key', requireAdmin, validateBody(changeKeySchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const { currentAccessKey, newAccessKey } = req.body as z.infer<typeof changeKeySchema>;
      const userResult = await db.query<{ id: string; access_key_hash: string }>(
        'SELECT id, access_key_hash FROM admin_users WHERE id = $1',
        [req.admin!.sub]
      );
      const user = userResult.rows[0];
      if (!user || !(await verifyAccessKey(currentAccessKey, user.access_key_hash))) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Current Admin Access Key is incorrect.');
      }

      const newHash = await hashAccessKey(newAccessKey);
      await db.query('UPDATE admin_users SET access_key_hash = $1, updated_at = NOW() WHERE id = $2', [
        newHash,
        user.id,
      ]);
      // Revoke all other active sessions
      await db.query(
        'UPDATE admin_sessions SET revoked_at = NOW() WHERE admin_user_id = $1 AND token_jti <> $2 AND revoked_at IS NULL',
        [user.id, req.admin!.jti]
      );

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: user.id,
        actorLabel: req.admin!.username,
        action: 'ADMIN_KEY_CHANGED',
        entityType: 'admin_user',
        entityId: user.id,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      res.json({ success: true, message: 'Admin Access Key updated successfully.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
