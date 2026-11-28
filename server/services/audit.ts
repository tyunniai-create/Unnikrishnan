import type { Request } from 'express';
import { db } from '../../src/db/index.ts';
import { auditLogs } from '../../src/db/schema.ts';

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function recordAuditEvent(params: {
  actorUserId?: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      oldValueJson: params.oldValue ?? null,
      newValueJson: params.newValue ?? null,
      ipAddress: params.ipAddress || 'unknown',
    });
  } catch (err) {
    console.error('Failed to write audit log entry:', err);
  }
}
