import type { DbClient } from '../../db/pool.js';

export interface AuditEntryInput {
  actorType: 'ADMIN' | 'DRIVER' | 'SYSTEM';
  actorId?: string | null;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(db: DbClient, entry: AuditEntryInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (
       actor_type, actor_id, actor_label, action, entity_type, entity_id,
       previous_values, new_values, ip_address, user_agent
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::inet, $10)`,
    [
      entry.actorType,
      entry.actorId ?? null,
      entry.actorLabel,
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.previousValues ? JSON.stringify(entry.previousValues) : null,
      entry.newValues ? JSON.stringify(entry.newValues) : null,
      entry.ipAddress ?? null,
      entry.userAgent ?? null,
    ]
  );
}
