/**
 * KAIROS v1.0 // Tamper-Evident Audit Hash Chain (Pure Cryptographic Helpers)
 */

import crypto from 'node:crypto';
import type { AuditChainVerification, AuditEventRecord } from '../types/kairos';

export function computeAuditEventHash(input: {
  id: string;
  workspaceId: number;
  userUid: string;
  userEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  prevHash: string;
  createdAtIso: string;
}): string {
  const canonical = JSON.stringify({
    id: input.id,
    workspaceId: input.workspaceId,
    userUid: input.userUid,
    userEmail: input.userEmail,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata,
    prevHash: input.prevHash,
    createdAtIso: input.createdAtIso,
  });

  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function verifyAuditEventsSequence(
  events: (AuditEventRecord & { createdAtIso?: string })[]
): AuditChainVerification {
  let expectedPrev = 'GENESIS';

  for (const evt of events) {
    if (evt.prevHash !== expectedPrev) {
      return {
        valid: false,
        totalEvents: events.length,
        brokenAtEventId: evt.id,
        checkedAt: new Date().toISOString(),
      };
    }

    const recomputed = computeAuditEventHash({
      id: evt.id,
      workspaceId: evt.workspaceId,
      userUid: evt.userUid,
      userEmail: evt.userEmail,
      action: evt.action,
      entityType: evt.entityType,
      entityId: evt.entityId,
      metadata: evt.metadata || {},
      prevHash: evt.prevHash,
      createdAtIso: evt.createdAtIso || evt.createdAt,
    });

    if (recomputed !== evt.eventHash) {
      return {
        valid: false,
        totalEvents: events.length,
        brokenAtEventId: evt.id,
        checkedAt: new Date().toISOString(),
      };
    }

    expectedPrev = evt.eventHash;
  }

  return {
    valid: true,
    totalEvents: events.length,
    brokenAtEventId: null,
    checkedAt: new Date().toISOString(),
  };
}
