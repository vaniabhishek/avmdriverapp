import { Router } from 'express';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth } from '../../middleware/auth.middleware.js';

export function createAuditLogsRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.get('/', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30) || 30));
      const offset = (page - 1) * limit;

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (typeof req.query.action === 'string' && req.query.action) {
        params.push(req.query.action);
        conditions.push(`action = $${params.length}`);
      }
      if (typeof req.query.entityType === 'string' && req.query.entityType) {
        params.push(req.query.entityType);
        conditions.push(`entity_type = $${params.length}`);
      }
      if (typeof req.query.actorType === 'string' && req.query.actorType) {
        params.push(req.query.actorType);
        conditions.push(`actor_type = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRes = await db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM audit_logs ${where}`,
        params
      );
      const total = Number(countRes.rows[0]?.total ?? '0');

      const dataRes = await db.query(
        `SELECT id, actor_type, actor_id, actor_label, action, entity_type, entity_id,
                previous_values, new_values, ip_address, created_at
         FROM audit_logs
         ${where}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      );

      res.json({
        success: true,
        data: dataRes.rows,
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

  return router;
}
