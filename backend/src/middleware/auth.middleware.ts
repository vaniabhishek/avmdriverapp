import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { DbClient } from '../db/pool.js';
import { AppError } from '../shared/types/api.js';

export interface AdminTokenPayload {
  sub: string;
  jti: string;
  username: string;
  displayName: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
}

export interface AuthenticatedRequest extends Request {
  admin?: AdminTokenPayload;
  requestId?: string;
}

export function createRequireAdminAuth(db: DbClient) {
  return async function requireAdminAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new AppError(401, 'UNAUTHORIZED', 'Admin authentication required.');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Missing bearer token.');
      }

      let decoded: AdminTokenPayload;
      try {
        decoded = jwt.verify(token, env.JWT_SECRET) as AdminTokenPayload;
      } catch {
        throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired Admin session.');
      }

      const sessionResult = await db.query<{
        id: string;
        is_active: boolean;
      }>(
        `SELECT s.id, u.is_active
         FROM admin_sessions s
         JOIN admin_users u ON u.id = s.admin_user_id
         WHERE s.token_jti = $1
           AND s.admin_user_id = $2
           AND s.revoked_at IS NULL
           AND s.expires_at > NOW()`,
        [decoded.jti, decoded.sub]
      );

      const session = sessionResult.rows[0];
      if (!session || !session.is_active) {
        throw new AppError(401, 'SESSION_REVOKED', 'Admin session has been revoked or expired.');
      }

      req.admin = decoded;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Optional auth check for shared endpoints (e.g., GET /vehicles returns INACTIVE vehicles only when authenticated as Admin).
 */
export function createOptionalAdminAuth(db: DbClient) {
  const strict = createRequireAdminAuth(db);
  return async function optionalAdminAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!req.headers.authorization) {
      return next();
    }
    return strict(req, res, (err) => {
      if (err) {
        return next(err);
      }
      return next();
    });
  };
}
