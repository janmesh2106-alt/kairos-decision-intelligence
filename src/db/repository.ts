/**
 * KAIROS v1.0 // PostgreSQL Data Access Repository (Drizzle ORM)
 * All queries are strictly scoped by workspaceId for tenant isolation.
 */

import crypto from 'node:crypto';
import { and, desc, eq, asc, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { evaluateRoleAssignmentPolicy, isValidWorkspaceRole } from '../middleware/auth.ts';
import {
  approvals,
  auditEvents,
  councilRuns,
  decisionVersions,
  decisions,
  dependencyStates,
  evidenceContradictions,
  evidenceDocuments,
  evidenceItems,
  executionTasks,
  graphEntities,
  graphRelationships,
  memberships,
  modelConfigHistory,
  notifications,
  organizations,
  realityMetrics,
  simulationRuns,
  systemSettings,
  users,
  workspaces,
} from './schema.ts';
import { buildStarterGraphForDecision } from '../data/seedData.ts';
import { getDefaultDependencyNetwork } from '../utils/dependencyEngine.ts';
import { computeAuditEventHash, verifyAuditEventsSequence } from '../utils/auditHash.ts';
import {
  calculateConfidenceScore,
  classifyClaimEpistemicState,
  evaluateFreshness,
  formatConfidenceExplanation,
  resolveFreshnessPolicyDays,
} from '../utils/epistemic.ts';
import type {
  ApprovalRecord,
  AuditChainVerification,
  AuditEventRecord,
  CouncilRun,
  Decision,
  DecisionVersionRecord,
  DependencyImpactAlert,
  DependencyVariable,
  EvidenceContradiction,
  EvidenceDocumentRecord,
  EvidenceItem,
  ExecutionStatusHistoryEntry,
  ExecutionTask,
  GraphEntity,
  GraphRelationship,
  ModelConfigHistoryRecord,
  NotificationItem,
  RealityMetricTracking,
  SavedSimulationRun,
  SystemSettingsRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceSummary,
} from '../types/kairos.ts';

export class PolicyError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'PolicyError';
    this.statusCode = statusCode;
  }
}

function handleDbError(context: string, error: unknown): never {
  if (error instanceof PolicyError) {
    throw error;
  }
  console.error(`Database error (${context}):`, error);
  throw new Error('Database operation failed. Please verify connectivity and retry.', { cause: error });
}

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

export async function appendAuditEventWithExecutor(
  executor: DbExecutor,
  input: {
    workspaceId: number;
    userUid: string;
    userEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<AuditEventRecord> {
  try {
    const latest = await executor
      .select({ eventHash: auditEvents.eventHash })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, input.workspaceId))
      .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
      .limit(1);

    const prevHash = latest[0]?.eventHash || 'GENESIS';
    const id = `evt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const createdAtIso = new Date().toISOString();
    const metadata = { ...(input.metadata || {}), createdAtIso };

    const eventHash = computeAuditEventHash({
      id,
      workspaceId: input.workspaceId,
      userUid: input.userUid,
      userEmail: input.userEmail,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata,
      prevHash,
      createdAtIso,
    });

    const [inserted] = await executor
      .insert(auditEvents)
      .values({
        id,
        workspaceId: input.workspaceId,
        userUid: input.userUid,
        userEmail: input.userEmail,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadataJson: metadata,
        prevHash,
        eventHash,
        createdAt: new Date(createdAtIso),
      })
      .returning();

    return {
      id: inserted.id,
      workspaceId: inserted.workspaceId,
      userUid: inserted.userUid,
      userEmail: inserted.userEmail,
      action: inserted.action,
      entityType: inserted.entityType,
      entityId: inserted.entityId,
      metadata: inserted.metadataJson,
      prevHash: inserted.prevHash,
      eventHash: inserted.eventHash,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('appendAuditEvent', err);
  }
}

export async function appendAuditEvent(input: {
  workspaceId: number;
  userUid: string;
  userEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}): Promise<AuditEventRecord> {
  return appendAuditEventWithExecutor(db, input);
}

export async function getAuditEvents(workspaceId: number, limit: number = 100): Promise<AuditEventRecord[]> {
  try {
    const rows = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspaceId))
      .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      userUid: r.userUid,
      userEmail: r.userEmail,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      metadata: r.metadataJson,
      prevHash: r.prevHash,
      eventHash: r.eventHash,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getAuditEvents', err);
  }
}

export async function verifyWorkspaceAuditChain(workspaceId: number): Promise<AuditChainVerification> {
  try {
    const rows = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspaceId))
      .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id));

    const mapped = rows.map((r) => {
      const meta = (r.metadataJson || {}) as Record<string, unknown>;
      const createdAtIso =
        typeof meta.createdAtIso === 'string' ? meta.createdAtIso : r.createdAt.toISOString();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        userUid: r.userUid,
        userEmail: r.userEmail,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        metadata: meta,
        prevHash: r.prevHash,
        eventHash: r.eventHash,
        createdAt: r.createdAt.toISOString(),
        createdAtIso,
      };
    });

    return verifyAuditEventsSequence(mapped);
  } catch (err) {
    handleDbError('verifyWorkspaceAuditChain', err);
  }
}

export async function createNotificationWithExecutor(
  executor: DbExecutor,
  input: {
    workspaceId: number;
    type: NotificationItem['type'];
    title: string;
    description: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }
): Promise<NotificationItem> {
  try {
    const id = `notif-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await executor
      .insert(notifications)
      .values({
        id,
        workspaceId: input.workspaceId,
        type: input.type,
        title: input.title,
        description: input.description,
        relatedEntityType: input.relatedEntityType || null,
        relatedEntityId: input.relatedEntityId || null,
        isRead: false,
      })
      .returning();

    return {
      id: row.id,
      type: row.type as NotificationItem['type'],
      title: row.title,
      description: row.description,
      relatedEntityType: row.relatedEntityType,
      relatedEntityId: row.relatedEntityId,
      isRead: row.isRead,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('createNotification', err);
  }
}

export async function createNotification(input: {
  workspaceId: number;
  type: NotificationItem['type'];
  title: string;
  description: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}): Promise<NotificationItem> {
  return createNotificationWithExecutor(db, input);
}

export async function getNotifications(workspaceId: number): Promise<NotificationItem[]> {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.workspaceId, workspaceId))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    return rows.map((r) => ({
      id: r.id,
      type: r.type as NotificationItem['type'],
      title: r.title,
      description: r.description,
      relatedEntityType: r.relatedEntityType,
      relatedEntityId: r.relatedEntityId,
      isRead: r.isRead,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getNotifications', err);
  }
}

export async function markNotificationRead(workspaceId: number, id: string): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.id, id)));
  } catch (err) {
    handleDbError('markNotificationRead', err);
  }
}

export async function markAllNotificationsRead(workspaceId: number): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.workspaceId, workspaceId));
  } catch (err) {
    handleDbError('markAllNotificationsRead', err);
  }
}

export interface UserRowIdentity {
  id: number;
  uid: string;
  email: string;
  displayName: string;
}

export type ReconciliationPlan =
  | { action: 'use_uid_user'; primaryUserId: number; duplicateInvitedIds: number[] }
  | { action: 'link_invited_user'; primaryUserId: number; duplicateInvitedIds: number[] }
  | { action: 'merge_into_uid_user'; primaryUserId: number; duplicateInvitedIds: number[] }
  | { action: 'conflict_real_uid'; primaryUserId: null; duplicateInvitedIds: [] }
  | { action: 'create_new_user'; primaryUserId: null; duplicateInvitedIds: [] };

/**
 * Pure reconciliation planner for matching verified Google Sign-In tokens with pending "invited-*" user records.
 * Prevents duplicate user records, orphaned memberships, and unauthorized unverified/cross-account email linking.
 */
export function planInvitationReconciliation(input: {
  uid: string;
  email: string;
  emailVerified: boolean;
  uidUser: UserRowIdentity | null;
  emailUsers: UserRowIdentity[];
}): ReconciliationPlan {
  const invitedMatches = input.emailUsers.filter((u) => u.uid.startsWith('invited-'));
  const otherRealMatches = input.emailUsers.filter(
    (u) => !u.uid.startsWith('invited-') && u.uid !== input.uid
  );

  // Never reconcile by email if the Firebase token email is unverified or synthetic.
  if (!input.emailVerified || !input.email || input.email.endsWith('@kairos.local')) {
    if (input.uidUser) {
      return { action: 'use_uid_user', primaryUserId: input.uidUser.id, duplicateInvitedIds: [] };
    }
    return { action: 'create_new_user', primaryUserId: null, duplicateInvitedIds: [] };
  }

  if (input.uidUser) {
    const dupInvitedIds = invitedMatches
      .filter((u) => u.id !== input.uidUser!.id)
      .map((u) => u.id);
    if (dupInvitedIds.length > 0) {
      return {
        action: 'merge_into_uid_user',
        primaryUserId: input.uidUser.id,
        duplicateInvitedIds: dupInvitedIds,
      };
    }
    return { action: 'use_uid_user', primaryUserId: input.uidUser.id, duplicateInvitedIds: [] };
  }

  // Prevent account takeover: never hijack or link to an existing real Firebase user with a different UID.
  if (otherRealMatches.length > 0) {
    return { action: 'conflict_real_uid', primaryUserId: null, duplicateInvitedIds: [] };
  }

  if (invitedMatches.length > 0) {
    const [primary, ...duplicates] = invitedMatches;
    return {
      action: 'link_invited_user',
      primaryUserId: primary.id,
      duplicateInvitedIds: duplicates.map((d) => d.id),
    };
  }

  return { action: 'create_new_user', primaryUserId: null, duplicateInvitedIds: [] };
}

/**
 * Atomic transactional user sync, verified invitation reconciliation, and personal workspace provisioning.
 */
export async function getOrCreateUserAndWorkspaces(
  uid: string,
  email: string,
  displayName?: string,
  emailVerified: boolean = false
): Promise<{
  dbUser: { id: number; uid: string; email: string; displayName: string };
  workspaces: WorkspaceSummary[];
}> {
  try {
    const normalizedEmail = (email || `${uid}@kairos.local`).trim().toLowerCase();
    const safeName = displayName || normalizedEmail.split('@')[0] || 'Executive User';

    return await db.transaction(async (tx) => {
      const [uidUser] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);

      const emailUsers =
        emailVerified && normalizedEmail && !normalizedEmail.endsWith('@kairos.local')
          ? await tx
              .select()
              .from(users)
              .where(sql`lower(${users.email}) = ${normalizedEmail}`)
              .orderBy(asc(users.id))
          : [];

      const plan = planInvitationReconciliation({
        uid,
        email: normalizedEmail,
        emailVerified,
        uidUser: uidUser || null,
        emailUsers,
      });

      let userRow: typeof users.$inferSelect;

      if (plan.action === 'use_uid_user') {
        const [updated] = await tx
          .update(users)
          .set({ email: normalizedEmail, displayName: safeName })
          .where(eq(users.id, plan.primaryUserId))
          .returning();
        userRow = updated;
      } else if (plan.action === 'link_invited_user') {
        const [linked] = await tx
          .update(users)
          .set({ uid, email: normalizedEmail, displayName: safeName })
          .where(eq(users.id, plan.primaryUserId))
          .returning();
        userRow = linked;
      } else if (plan.action === 'merge_into_uid_user') {
        const [updated] = await tx
          .update(users)
          .set({ email: normalizedEmail, displayName: safeName })
          .where(eq(users.id, plan.primaryUserId))
          .returning();
        userRow = updated;
      } else {
        if (plan.action === 'conflict_real_uid') {
          console.warn(
            `[Security] Blocked email-based invitation linking for UID ${uid} because another real user holds email ${normalizedEmail}.`
          );
        }
        const [created] = await tx
          .insert(users)
          .values({ uid, email: normalizedEmail, displayName: safeName })
          .returning();
        userRow = created;
      }

      // Consolidate any duplicate invited-* user records into userRow.id without creating orphaned or duplicate memberships.
      if (plan.duplicateInvitedIds.length > 0) {
        const existingPrimaryMemberships = await tx
          .select({ workspaceId: memberships.workspaceId })
          .from(memberships)
          .where(eq(memberships.userId, userRow.id));
        const ownedWorkspaceIds = new Set(existingPrimaryMemberships.map((m) => m.workspaceId));

        const dupMemberships = await tx
          .select()
          .from(memberships)
          .where(inArray(memberships.userId, plan.duplicateInvitedIds));

        for (const dm of dupMemberships) {
          if (!ownedWorkspaceIds.has(dm.workspaceId)) {
            await tx
              .update(memberships)
              .set({ userId: userRow.id })
              .where(eq(memberships.id, dm.id));
            ownedWorkspaceIds.add(dm.workspaceId);
          } else {
            await tx.delete(memberships).where(eq(memberships.id, dm.id));
          }
        }

        await tx.delete(users).where(inArray(users.id, plan.duplicateInvitedIds));
      }

      let memberRows = await tx
        .select({
          membershipId: memberships.id,
          role: memberships.role,
          workspaceId: workspaces.id,
          workspaceName: workspaces.name,
          workspaceDesc: workspaces.description,
          workspaceIsDemo: workspaces.isDemo,
          orgId: organizations.id,
          orgName: organizations.name,
        })
        .from(memberships)
        .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
        .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
        .where(eq(memberships.userId, userRow.id));

      if (memberRows.length === 0) {
        const slug = `org-${uid.slice(0, 12).toLowerCase()}-${Date.now().toString(36)}`;
        const [org] = await tx
          .insert(organizations)
          .values({
            slug,
            name: `${safeName}'s Organization`,
            isDemo: false,
          })
          .returning();

        const [ws] = await tx
          .insert(workspaces)
          .values({
            organizationId: org.id,
            name: 'Executive Command Workspace',
            description: 'Primary strategic decision workspace',
            isDemo: false,
          })
          .returning();

        const [createdMembership] = await tx
          .insert(memberships)
          .values({
            userId: userRow.id,
            organizationId: org.id,
            workspaceId: ws.id,
            role: 'owner',
          })
          .returning();

        await tx.insert(systemSettings).values({
          id: `settings-ws-${ws.id}`,
          workspaceId: ws.id,
          activeModel: 'gemini-4-hydrogen',
          allowFallback: true,
          requireDualApproval: false,
          preventSelfApproval: true,
          freshnessThresholdDays: 180,
          updatedByEmail: normalizedEmail,
        });

        await tx.insert(dependencyStates).values({
          id: `dep-ws-${ws.id}`,
          workspaceId: ws.id,
          decisionId: null,
          variablesJson: getDefaultDependencyNetwork(),
          impactLogJson: [],
        });

        await appendAuditEventWithExecutor(tx, {
          workspaceId: ws.id,
          userUid: uid,
          userEmail: normalizedEmail,
          action: 'WORKSPACE_INITIALIZED',
          entityType: 'workspace',
          entityId: String(ws.id),
          metadata: { organizationName: org.name, workspaceName: ws.name },
        });

        await createNotificationWithExecutor(tx, {
          workspaceId: ws.id,
          type: 'info',
          title: 'EXECUTIVE WORKSPACE PROVISIONED',
          description:
            'Your isolated PostgreSQL decision workspace is active. Create your first strategic decision or upload evidence.',
          relatedEntityType: 'workspace',
          relatedEntityId: String(ws.id),
        });

        memberRows = [
          {
            membershipId: createdMembership.id,
            role: 'owner',
            workspaceId: ws.id,
            workspaceName: ws.name,
            workspaceDesc: ws.description,
            workspaceIsDemo: ws.isDemo,
            orgId: org.id,
            orgName: org.name,
          },
        ];
      }

      return {
        dbUser: {
          id: userRow.id,
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.displayName,
        },
        workspaces: memberRows.map((m) => ({
          id: m.workspaceId,
          organizationId: m.orgId,
          organizationName: m.orgName,
          name: m.workspaceName,
          description: m.workspaceDesc,
          role: m.role as WorkspaceRole,
          isDemo: m.workspaceIsDemo,
        })),
      };
    });
  } catch (err) {
    handleDbError('getOrCreateUserAndWorkspaces', err);
  }
}

export async function createWorkspaceForUser(input: {
  userId: number;
  uid: string;
  email: string;
  name: string;
  description?: string;
}): Promise<WorkspaceSummary> {
  try {
    // Reuse user's first organization or create a new one
    const existing = await db
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.userId, input.userId))
      .limit(1);

    let orgId = existing[0]?.organizationId;
    let orgName = 'Executive Organization';
    if (!orgId) {
      const [org] = await db
        .insert(organizations)
        .values({
          slug: `org-${Date.now().toString(36)}`,
          name: `${input.name} Org`,
          isDemo: false,
        })
        .returning();
      orgId = org.id;
      orgName = org.name;
    } else {
      const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
      if (org) orgName = org.name;
    }

    const [ws] = await db
      .insert(workspaces)
      .values({
        organizationId: orgId,
        name: input.name,
        description: input.description || '',
        isDemo: false,
      })
      .returning();

    await db.insert(memberships).values({
      userId: input.userId,
      organizationId: orgId,
      workspaceId: ws.id,
      role: 'owner',
    });

    await db.insert(systemSettings).values({
      id: `settings-ws-${ws.id}`,
      workspaceId: ws.id,
      activeModel: 'gemini-4-hydrogen',
      allowFallback: true,
      requireDualApproval: false,
      preventSelfApproval: true,
      freshnessThresholdDays: 180,
      updatedByEmail: input.email,
    });

    await db.insert(dependencyStates).values({
      id: `dep-ws-${ws.id}`,
      workspaceId: ws.id,
      decisionId: null,
      variablesJson: getDefaultDependencyNetwork(),
      impactLogJson: [],
    });

    await appendAuditEvent({
      workspaceId: ws.id,
      userUid: input.uid,
      userEmail: input.email,
      action: 'WORKSPACE_CREATED',
      entityType: 'workspace',
      entityId: String(ws.id),
      metadata: { name: ws.name },
    });

    return {
      id: ws.id,
      organizationId: orgId,
      organizationName: orgName,
      name: ws.name,
      description: ws.description,
      role: 'owner',
      isDemo: false,
    };
  } catch (err) {
    handleDbError('createWorkspaceForUser', err);
  }
}

export async function getWorkspaceMembership(userId: number, workspaceId: number) {
  try {
    const [row] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.workspaceId, workspaceId)))
      .limit(1);
    return row || null;
  } catch (err) {
    handleDbError('getWorkspaceMembership', err);
  }
}

export async function getWorkspaceMembers(workspaceId: number): Promise<WorkspaceMemberRecord[]> {
  try {
    const rows = await db
      .select({
        id: memberships.id,
        userId: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        role: memberships.role,
        createdAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.workspaceId, workspaceId));

    return rows.map((r) => ({
      ...r,
      role: r.role as WorkspaceRole,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getWorkspaceMembers', err);
  }
}

export async function updateMemberRole(
  workspaceId: number,
  membershipId: number,
  role: WorkspaceRole,
  actorRole: WorkspaceRole
): Promise<WorkspaceMemberRecord | null> {
  try {
    if (!isValidWorkspaceRole(role)) {
      throw new PolicyError(400, 'Invalid RBAC role.');
    }

    return await db.transaction(async (tx) => {
      const wsMemberships = await tx
        .select()
        .from(memberships)
        .where(eq(memberships.workspaceId, workspaceId))
        .for('update');

      const target = wsMemberships.find((m) => m.id === membershipId);
      if (!target) return null;

      const currentOwnerCount = wsMemberships.filter((m) => m.role === 'owner').length;
      const policy = evaluateRoleAssignmentPolicy({
        actorRole,
        targetCurrentRole: target.role as WorkspaceRole,
        newRole: role,
        currentOwnerCount,
      });

      if (!policy.allowed) {
        throw new PolicyError(policy.statusCode || 403, policy.error || 'Forbidden: Role change denied.');
      }

      const [updated] = await tx
        .update(memberships)
        .set({ role })
        .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.id, membershipId)))
        .returning();

      const [userRow] = await tx.select().from(users).where(eq(users.id, updated.userId)).limit(1);

      return {
        id: updated.id,
        userId: updated.userId,
        uid: userRow?.uid || '',
        email: userRow?.email || '',
        displayName: userRow?.displayName || '',
        role: updated.role as WorkspaceRole,
        createdAt: updated.createdAt.toISOString(),
      };
    });
  } catch (err) {
    handleDbError('updateMemberRole', err);
  }
}

export async function inviteMemberByEmail(input: {
  workspaceId: number;
  email: string;
  role: WorkspaceRole;
  actorRole: WorkspaceRole;
}): Promise<WorkspaceMemberRecord> {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!isValidWorkspaceRole(input.role)) {
      throw new PolicyError(400, 'Invalid RBAC role.');
    }

    return await db.transaction(async (tx) => {
      const [ws] = await tx.select().from(workspaces).where(eq(workspaces.id, input.workspaceId));
      if (!ws) throw new PolicyError(404, 'Workspace not found');

      const wsMemberships = await tx
        .select()
        .from(memberships)
        .where(eq(memberships.workspaceId, input.workspaceId))
        .for('update');

      const currentOwnerCount = wsMemberships.filter((m) => m.role === 'owner').length;

      const matchingUsers = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .orderBy(asc(users.id));

      // Prefer an already-authenticated user over a pending placeholder if multiple exist
      let targetUser =
        matchingUsers.find((u) => !u.uid.startsWith('invited-')) || matchingUsers[0] || null;

      const existingMembership = targetUser
        ? wsMemberships.find((m) => m.userId === targetUser!.id)
        : null;

      const policy = evaluateRoleAssignmentPolicy({
        actorRole: input.actorRole,
        targetCurrentRole: (existingMembership?.role as WorkspaceRole) ?? null,
        newRole: input.role,
        currentOwnerCount,
      });

      if (!policy.allowed) {
        throw new PolicyError(policy.statusCode || 403, policy.error || 'Forbidden: Role assignment denied.');
      }

      if (!targetUser) {
        const [created] = await tx
          .insert(users)
          .values({
            uid: `invited-${crypto.randomBytes(6).toString('hex')}`,
            email: normalizedEmail,
            displayName: normalizedEmail.split('@')[0],
          })
          .returning();
        targetUser = created;
      }

      if (existingMembership) {
        const [updatedMembership] = await tx
          .update(memberships)
          .set({ role: input.role })
          .where(
            and(eq(memberships.workspaceId, input.workspaceId), eq(memberships.id, existingMembership.id))
          )
          .returning();

        return {
          id: updatedMembership.id,
          userId: targetUser.id,
          uid: targetUser.uid,
          email: targetUser.email,
          displayName: targetUser.displayName,
          role: input.role,
          createdAt: updatedMembership.createdAt.toISOString(),
        };
      }

      const [createdMembership] = await tx
        .insert(memberships)
        .values({
          userId: targetUser.id,
          organizationId: ws.organizationId,
          workspaceId: input.workspaceId,
          role: input.role,
        })
        .returning();

      return {
        id: createdMembership.id,
        userId: targetUser.id,
        uid: targetUser.uid,
        email: targetUser.email,
        displayName: targetUser.displayName,
        role: input.role,
        createdAt: createdMembership.createdAt.toISOString(),
      };
    });
  } catch (err) {
    handleDbError('inviteMemberByEmail', err);
  }
}

// -------------------------------------------------------------
// DECISIONS & IMMUTABLE VERSIONS
// -------------------------------------------------------------

function mapDecisionRow(row: typeof decisions.$inferSelect): Decision {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    code: row.code,
    title: row.title,
    problemStatement: row.problemStatement,
    organization: row.organizationName,
    industry: row.industry,
    geographicScope: row.geographicScope,
    decisionOwner: row.decisionOwner,
    strategicObjective: row.strategicObjective,
    capitalAllocation: row.capitalAllocation,
    budget: row.budget,
    timeHorizonMonths: row.timeHorizonMonths,
    riskTolerance: row.riskTolerance as Decision['riskTolerance'],
    constraints: (row.constraintsJson || []) as Decision['constraints'],
    objectives: (row.objectivesJson || []) as Decision['objectives'],
    successCriteria: (row.successCriteriaJson || []) as string[],
    tags: (row.tagsJson || []) as string[],
    status: row.status as Decision['status'],
    version: row.version,
    createdByUid: row.createdByUid,
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getDecisions(workspaceId: number): Promise<Decision[]> {
  try {
    const rows = await db
      .select()
      .from(decisions)
      .where(eq(decisions.workspaceId, workspaceId))
      .orderBy(desc(decisions.updatedAt));
    return rows.map(mapDecisionRow);
  } catch (err) {
    handleDbError('getDecisions', err);
  }
}

export async function getDecisionById(workspaceId: number, decisionId: string): Promise<Decision | null> {
  try {
    const [row] = await db
      .select()
      .from(decisions)
      .where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, decisionId)))
      .limit(1);
    return row ? mapDecisionRow(row) : null;
  } catch (err) {
    handleDbError('getDecisionById', err);
  }
}

export async function createDecision(input: {
  workspaceId: number;
  uid: string;
  email: string;
  data: Partial<Decision>;
}): Promise<Decision> {
  try {
    const existing = await getDecisions(input.workspaceId);
    const id = `dec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const year = new Date().getFullYear();
    const maxSeq = existing.reduce((max, d) => {
      const m = String(d.code || '').match(/DEC-\d{4}-(\d+)/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const code = `DEC-${year}-${String(maxSeq + 1).padStart(3, '0')}`;

    const [row] = await db
      .insert(decisions)
      .values({
        id,
        workspaceId: input.workspaceId,
        code,
        title: input.data.title || 'Untitled Strategic Decision',
        problemStatement: input.data.problemStatement || '',
        organizationName: input.data.organization || 'Executive Organization',
        industry: input.data.industry || 'Enterprise Strategy',
        geographicScope: input.data.geographicScope || 'Global',
        decisionOwner: input.data.decisionOwner || input.email,
        strategicObjective: input.data.strategicObjective || '',
        capitalAllocation: Number(input.data.capitalAllocation ?? 1000000),
        budget: Number(input.data.budget ?? input.data.capitalAllocation ?? 1000000),
        timeHorizonMonths: Number(input.data.timeHorizonMonths ?? 24),
        riskTolerance: input.data.riskTolerance || 'calculated',
        constraintsJson: input.data.constraints || [],
        objectivesJson: input.data.objectives || [],
        successCriteriaJson: input.data.successCriteria || [],
        tagsJson: input.data.tags || ['Strategy'],
        status: 'draft',
        version: 1,
        createdByUid: input.uid,
        isDemo: false,
      })
      .returning();

    const mapped = mapDecisionRow(row);

    await db.insert(decisionVersions).values({
      decisionId: mapped.id,
      workspaceId: input.workspaceId,
      version: 1,
      snapshotJson: mapped as unknown as Record<string, unknown>,
      changeSummary: 'Initial strategic dossier authored',
      authorEmail: input.email,
    });

    const starterGraph = buildStarterGraphForDecision(mapped);
    if (starterGraph.entities.length > 0) {
      await db.insert(graphEntities).values(
        starterGraph.entities.map((e) => ({
          id: e.id,
          workspaceId: input.workspaceId,
          decisionId: mapped.id,
          label: e.label,
          type: e.type,
          cluster: e.cluster || 'Core Decision',
          value: e.value ?? null,
          unit: e.unit ?? null,
          confidence: e.confidence ?? 80,
          x: e.x,
          y: e.y,
        }))
      );
    }
    if (starterGraph.relationships.length > 0) {
      await db.insert(graphRelationships).values(
        starterGraph.relationships.map((r) => ({
          id: r.id,
          workspaceId: input.workspaceId,
          sourceId: r.source,
          targetId: r.target,
          type: r.type,
          label: r.label,
          isDirectional: r.isDirectional,
        }))
      );
    }

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'DECISION_CREATED',
      entityType: 'decision',
      entityId: mapped.id,
      metadata: { code: mapped.code, title: mapped.title, capitalAllocation: mapped.capitalAllocation },
    });

    return mapped;
  } catch (err) {
    handleDbError('createDecision', err);
  }
}

export async function updateDecision(input: {
  workspaceId: number;
  decisionId: string;
  uid: string;
  email: string;
  updates: Partial<Decision>;
  changeSummary?: string;
  supersedeApprovals?: boolean;
  auditAction?: string;
}): Promise<Decision | null> {
  try {
    const existing = await getDecisionById(input.workspaceId, input.decisionId);
    if (!existing) return null;

    const nextVersion = existing.version + 1;

    const mapped = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(decisions)
        .set({
          title: input.updates.title ?? existing.title,
          problemStatement: input.updates.problemStatement ?? existing.problemStatement,
          organizationName: input.updates.organization ?? existing.organization,
          industry: input.updates.industry ?? existing.industry,
          geographicScope: input.updates.geographicScope ?? existing.geographicScope,
          decisionOwner: input.updates.decisionOwner ?? existing.decisionOwner,
          strategicObjective: input.updates.strategicObjective ?? existing.strategicObjective,
          capitalAllocation: input.updates.capitalAllocation ?? existing.capitalAllocation,
          budget: input.updates.budget ?? existing.budget,
          timeHorizonMonths: input.updates.timeHorizonMonths ?? existing.timeHorizonMonths,
          riskTolerance: input.updates.riskTolerance ?? existing.riskTolerance,
          constraintsJson: input.updates.constraints ?? existing.constraints,
          objectivesJson: input.updates.objectives ?? existing.objectives,
          successCriteriaJson: input.updates.successCriteria ?? existing.successCriteria,
          tagsJson: input.updates.tags ?? existing.tags,
          status: input.updates.status ?? existing.status,
          version: nextVersion,
          updatedAt: new Date(),
        })
        .where(and(eq(decisions.workspaceId, input.workspaceId), eq(decisions.id, input.decisionId)))
        .returning();

      const nextMapped = mapDecisionRow(row);

      await tx.insert(decisionVersions).values({
        decisionId: nextMapped.id,
        workspaceId: input.workspaceId,
        version: nextVersion,
        snapshotJson: nextMapped as unknown as Record<string, unknown>,
        changeSummary: input.changeSummary || `Updated to version v${nextVersion}`,
        authorEmail: input.email,
      });

      if (input.supersedeApprovals) {
        await tx
          .update(approvals)
          .set({ status: 'superseded' })
          .where(
            and(
              eq(approvals.workspaceId, input.workspaceId),
              eq(approvals.decisionId, input.decisionId),
              inArray(approvals.status, ['pending', 'approved', 'approved_with_conditions'])
            )
          );
      }

      return nextMapped;
    });

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action:
        input.auditAction ||
        (input.updates.status && input.updates.status !== existing.status
          ? 'DECISION_STATUS_TRANSITION'
          : 'DECISION_UPDATED'),
      entityType: 'decision',
      entityId: mapped.id,
      metadata: {
        fromVersion: existing.version,
        toVersion: nextVersion,
        previousStatus: existing.status,
        status: mapped.status,
        supersededPriorApprovals: Boolean(input.supersedeApprovals),
        changeSummary: input.changeSummary || 'Updated specification',
      },
    });

    return mapped;
  } catch (err) {
    handleDbError('updateDecision', err);
  }
}

export async function deleteDecision(workspaceId: number, decisionId: string, uid: string, email: string): Promise<boolean> {
  try {
    const existing = await getDecisionById(workspaceId, decisionId);
    if (!existing) return false;
    await db
      .delete(decisions)
      .where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, decisionId)));

    await appendAuditEvent({
      workspaceId,
      userUid: uid,
      userEmail: email,
      action: 'DECISION_DELETED',
      entityType: 'decision',
      entityId: decisionId,
      metadata: { code: existing.code, title: existing.title },
    });
    return true;
  } catch (err) {
    handleDbError('deleteDecision', err);
  }
}

export async function getDecisionVersions(workspaceId: number, decisionId: string): Promise<DecisionVersionRecord[]> {
  try {
    const rows = await db
      .select()
      .from(decisionVersions)
      .where(and(eq(decisionVersions.workspaceId, workspaceId), eq(decisionVersions.decisionId, decisionId)))
      .orderBy(desc(decisionVersions.version));

    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      version: r.version,
      snapshot: r.snapshotJson as unknown as Decision,
      changeSummary: r.changeSummary,
      authorEmail: r.authorEmail,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getDecisionVersions', err);
  }
}

// -------------------------------------------------------------
// EVIDENCE, DOCUMENTS & CONTRADICTIONS
// -------------------------------------------------------------

function mapEvidenceRow(
  row: typeof evidenceItems.$inferSelect,
  thresholdDays: number = 180,
  categoryPolicies?: Partial<Record<EvidenceItem['sourceType'], number>> | null
): EvidenceItem {
  const sourceType = row.sourceType as EvidenceItem['sourceType'];
  const effectivePolicyDays = resolveFreshnessPolicyDays(
    sourceType,
    row.freshnessPolicyDays,
    thresholdDays,
    categoryPolicies
  );
  const freshness = evaluateFreshness(
    row.publicationDate,
    effectivePolicyDays,
    new Date(),
    row.reviewByDate
  );

  return {
    id: row.id,
    title: row.title,
    epistemicType: row.epistemicType as EvidenceItem['epistemicType'],
    claimSubcategory: (row.claimSubcategory as EvidenceItem['claimSubcategory']) || undefined,
    sourceType,
    sourceDocument: row.sourceDocument,
    documentId: row.documentId,
    sourceUrl: row.sourceUrl || undefined,
    pageReference: row.pageReference || undefined,
    sourceLimitation: row.sourceLimitation || undefined,
    publicationDate: row.publicationDate,
    retrievalDate: row.retrievalDate,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    reviewByDate: row.reviewByDate || null,
    freshnessPolicyDays: effectivePolicyDays,
    isStale: freshness.isStale,
    daysSincePublication: freshness.daysSincePublication,
    extractedClaim: row.extractedClaim,
    supportingPassage: row.supportingPassage,
    verificationStatus: row.verificationStatus as EvidenceItem['verificationStatus'],
    confidenceScore: row.confidenceScore,
    confidenceFactors: row.confidenceFactorsJson as unknown as EvidenceItem['confidenceFactors'],
    reliabilityExplanation: row.reliabilityExplanation,
    extractionModel: row.extractionModel || null,
    extractionSourceMode: (row.extractionSourceMode as EvidenceItem['extractionSourceMode']) || undefined,
    extractionPromptVersion: row.extractionPromptVersion || null,
    associatedDecisionId: row.associatedDecisionId,
    dependsOnEvidenceIds: row.dependsOnEvidenceIdsJson || [],
    relatedEntityIds: row.relatedEntityIdsJson || [],
    isDemo: row.isDemo,
  };
}

export async function getEvidence(workspaceId: number, decisionId?: string): Promise<EvidenceItem[]> {
  try {
    const whereClause = decisionId
      ? and(eq(evidenceItems.workspaceId, workspaceId), eq(evidenceItems.associatedDecisionId, decisionId))
      : eq(evidenceItems.workspaceId, workspaceId);

    const [rows, settings] = await Promise.all([
      db.select().from(evidenceItems).where(whereClause).orderBy(desc(evidenceItems.createdAt)),
      getSystemSettings(workspaceId).catch(() => null),
    ]);

    return rows.map((r) =>
      mapEvidenceRow(
        r,
        settings?.freshnessThresholdDays ?? 180,
        settings?.categoryFreshnessPolicies
      )
    );
  } catch (err) {
    handleDbError('getEvidence', err);
  }
}

export async function saveEvidenceDocument(input: {
  workspaceId: number;
  decisionId?: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  extractedText: string;
  pageCount?: number | null;
  extractedClaimsCount?: number;
  extractionStatus?: 'completed' | 'failed';
  errorMessage?: string | null;
  uploadedByUid: string;
}): Promise<EvidenceDocumentRecord & { duplicateDetected: boolean }> {
  try {
    const status = input.extractionStatus || 'completed';
    if (status === 'completed' && input.fileHash) {
      const existing = await db
        .select()
        .from(evidenceDocuments)
        .where(
          and(
            eq(evidenceDocuments.workspaceId, input.workspaceId),
            eq(evidenceDocuments.fileHash, input.fileHash),
            eq(evidenceDocuments.extractionStatus, 'completed')
          )
        )
        .limit(1);

      if (existing[0]) {
        return {
          id: existing[0].id,
          decisionId: existing[0].decisionId,
          fileName: existing[0].fileName,
          mimeType: existing[0].mimeType,
          fileSize: existing[0].fileSize,
          fileHash: existing[0].fileHash,
          extractedText: existing[0].extractedText,
          extractionStatus: 'completed',
          errorMessage: existing[0].errorMessage,
          pageCount: existing[0].pageCount,
          extractedClaimsCount: existing[0].extractedClaimsCount,
          uploadedByUid: existing[0].uploadedByUid,
          createdAt: existing[0].createdAt.toISOString(),
          duplicateDetected: true,
        };
      }
    }

    const id = `doc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(evidenceDocuments)
      .values({
        id,
        workspaceId: input.workspaceId,
        decisionId: input.decisionId || null,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        fileHash: input.fileHash,
        extractedText: input.extractedText,
        extractionStatus: status,
        errorMessage: input.errorMessage || null,
        pageCount: input.pageCount ?? null,
        extractedClaimsCount: input.extractedClaimsCount ?? 0,
        uploadedByUid: input.uploadedByUid,
      })
      .returning();

    return {
      id: row.id,
      decisionId: row.decisionId,
      fileName: row.fileName,
      mimeType: row.mimeType,
      fileSize: row.fileSize,
      fileHash: row.fileHash,
      extractedText: row.extractedText,
      extractionStatus: row.extractionStatus as 'completed' | 'failed',
      errorMessage: row.errorMessage,
      pageCount: row.pageCount,
      extractedClaimsCount: row.extractedClaimsCount,
      uploadedByUid: row.uploadedByUid,
      createdAt: row.createdAt.toISOString(),
      duplicateDetected: false,
    };
  } catch (err) {
    handleDbError('saveEvidenceDocument', err);
  }
}

export async function updateEvidenceDocumentClaimsCount(
  workspaceId: number,
  documentId: string,
  extractedClaimsCount: number
): Promise<void> {
  try {
    await db
      .update(evidenceDocuments)
      .set({ extractedClaimsCount })
      .where(and(eq(evidenceDocuments.workspaceId, workspaceId), eq(evidenceDocuments.id, documentId)));
  } catch (err) {
    handleDbError('updateEvidenceDocumentClaimsCount', err);
  }
}

export async function getEvidenceDocuments(workspaceId: number): Promise<EvidenceDocumentRecord[]> {
  try {
    const rows = await db
      .select()
      .from(evidenceDocuments)
      .where(eq(evidenceDocuments.workspaceId, workspaceId))
      .orderBy(desc(evidenceDocuments.createdAt));

    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      fileName: r.fileName,
      mimeType: r.mimeType,
      fileSize: r.fileSize,
      fileHash: r.fileHash,
      extractedText: r.extractedText,
      extractionStatus: r.extractionStatus as 'completed' | 'failed',
      errorMessage: r.errorMessage,
      pageCount: r.pageCount,
      extractedClaimsCount: r.extractedClaimsCount,
      uploadedByUid: r.uploadedByUid,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getEvidenceDocuments', err);
  }
}

export async function getEvidenceDocumentById(
  workspaceId: number,
  documentId: string
): Promise<EvidenceDocumentRecord | null> {
  try {
    const [r] = await db
      .select()
      .from(evidenceDocuments)
      .where(and(eq(evidenceDocuments.workspaceId, workspaceId), eq(evidenceDocuments.id, documentId)))
      .limit(1);
    if (!r) return null;

    return {
      id: r.id,
      decisionId: r.decisionId,
      fileName: r.fileName,
      mimeType: r.mimeType,
      fileSize: r.fileSize,
      fileHash: r.fileHash,
      extractedText: r.extractedText,
      extractionStatus: r.extractionStatus as 'completed' | 'failed',
      errorMessage: r.errorMessage,
      pageCount: r.pageCount,
      extractedClaimsCount: r.extractedClaimsCount,
      uploadedByUid: r.uploadedByUid,
      createdAt: r.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('getEvidenceDocumentById', err);
  }
}

export async function deleteEvidenceDocument(input: {
  workspaceId: number;
  documentId: string;
  uid: string;
  email: string;
}): Promise<boolean> {
  try {
    const [deleted] = await db
      .delete(evidenceDocuments)
      .where(
        and(
          eq(evidenceDocuments.workspaceId, input.workspaceId),
          eq(evidenceDocuments.id, input.documentId)
        )
      )
      .returning();

    if (!deleted) return false;

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'DOCUMENT_DELETED',
      entityType: 'evidence_document',
      entityId: deleted.id,
      metadata: { fileName: deleted.fileName, fileHash: deleted.fileHash },
    });

    return true;
  } catch (err) {
    handleDbError('deleteEvidenceDocument', err);
  }
}

export async function createEvidence(input: {
  workspaceId: number;
  uid: string;
  email: string;
  item: Partial<EvidenceItem>;
}): Promise<EvidenceItem> {
  try {
    const id = input.item.id || `evi-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const pubDate = input.item.publicationDate || new Date().toISOString().split('T')[0];
    const retDate = input.item.retrievalDate || new Date().toISOString().split('T')[0];
    const sourceType = input.item.sourceType || 'market_research';
    const settings = await getSystemSettings(input.workspaceId).catch(() => null);
    const policyDays = resolveFreshnessPolicyDays(
      sourceType,
      input.item.freshnessPolicyDays,
      settings?.freshnessThresholdDays ?? 180,
      settings?.categoryFreshnessPolicies
    );

    const isAi =
      input.item.extractionSourceMode === 'gemini' ||
      input.item.extractionSourceMode === 'deterministic_fallback';

    const classified = classifyClaimEpistemicState({
      epistemicType: input.item.epistemicType || 'FACT',
      claimSubcategory: input.item.claimSubcategory,
      verificationStatus: input.item.verificationStatus || 'provisional',
      extractedClaim: input.item.extractedClaim || '',
      supportingPassage: input.item.supportingPassage || '',
      sourceLimitation: input.item.sourceLimitation,
      isAiExtracted: isAi,
    });

    const extractionReliability =
      input.item.confidenceFactors?.extractionReliability ?? classified.extractionReliability;

    const existingContradictions = input.item.associatedDecisionId
      ? await db
          .select({ id: evidenceContradictions.id })
          .from(evidenceContradictions)
          .where(
            and(
              eq(evidenceContradictions.workspaceId, input.workspaceId),
              eq(evidenceContradictions.decisionId, input.item.associatedDecisionId),
              eq(evidenceContradictions.resolutionStatus, 'unresolved')
            )
          )
      : [];

    const factors = calculateConfidenceScore(
      {
        sourceType,
        publicationDate: pubDate,
        freshnessPolicyDays: policyDays,
        verificationStatus: classified.verificationStatus,
        dependsOnEvidenceIds: input.item.dependsOnEvidenceIds || [],
        reviewByDate: input.item.reviewByDate || null,
      },
      existingContradictions.length,
      new Date(),
      extractionReliability
    );

    const [row] = await db
      .insert(evidenceItems)
      .values({
        id,
        workspaceId: input.workspaceId,
        associatedDecisionId: input.item.associatedDecisionId || '',
        documentId: input.item.documentId || null,
        title: input.item.title || 'Untitled Evidence Record',
        epistemicType: classified.epistemicType,
        claimSubcategory: classified.claimSubcategory,
        sourceType,
        sourceDocument: input.item.sourceDocument || 'Direct Intelligence Entry',
        sourceUrl: input.item.sourceUrl || null,
        pageReference: input.item.pageReference || null,
        sourceLimitation: classified.sourceLimitation || input.item.sourceLimitation || null,
        publicationDate: pubDate,
        retrievalDate: retDate,
        lastVerifiedAt: classified.verificationStatus === 'verified' ? new Date() : null,
        reviewByDate: input.item.reviewByDate || null,
        freshnessPolicyDays: policyDays,
        extractedClaim: input.item.extractedClaim || '',
        supportingPassage: input.item.supportingPassage || '',
        verificationStatus: classified.verificationStatus,
        confidenceScore: factors.computedScore,
        confidenceFactorsJson: factors as unknown as Record<string, number>,
        reliabilityExplanation:
          input.item.reliabilityExplanation?.trim() || formatConfidenceExplanation(factors),
        extractionModel: input.item.extractionModel || null,
        extractionSourceMode: input.item.extractionSourceMode || 'manual',
        extractionPromptVersion: input.item.extractionPromptVersion || null,
        dependsOnEvidenceIdsJson: input.item.dependsOnEvidenceIds || [],
        relatedEntityIdsJson: input.item.relatedEntityIds || [],
        isDemo: false,
      })
      .returning();

    const mapped = mapEvidenceRow(
      row,
      settings?.freshnessThresholdDays ?? 180,
      settings?.categoryFreshnessPolicies
    );

    // Register into Intelligence Graph
    const entityType =
      mapped.epistemicType === 'FACT'
        ? 'evidence'
        : mapped.epistemicType === 'ASSUMPTION'
        ? 'assumption'
        : mapped.epistemicType === 'HYPOTHESIS'
        ? 'hypothesis'
        : 'recommendation';

    await db.insert(graphEntities).values({
      id: `node-${mapped.id}`,
      workspaceId: input.workspaceId,
      decisionId: mapped.associatedDecisionId,
      label: mapped.title.slice(0, 34),
      type: entityType,
      cluster: 'Evidence Pool',
      confidence: mapped.confidenceScore,
      x: 240 + Math.round(Math.random() * 400),
      y: 160 + Math.round(Math.random() * 280),
    });

    if (mapped.associatedDecisionId) {
      await db.insert(graphRelationships).values({
        id: `rel-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        workspaceId: input.workspaceId,
        sourceId: `node-${mapped.id}`,
        targetId: `node-${mapped.associatedDecisionId}`,
        type: mapped.epistemicType === 'FACT' ? 'supports' : 'influences',
        label: mapped.epistemicType,
        isDirectional: true,
      });
    }

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'EVIDENCE_CREATED',
      entityType: 'evidence',
      entityId: mapped.id,
      metadata: {
        title: mapped.title,
        epistemicType: mapped.epistemicType,
        claimSubcategory: mapped.claimSubcategory,
        confidenceScore: mapped.confidenceScore,
        extractionSourceMode: mapped.extractionSourceMode,
      },
    });

    return mapped;
  } catch (err) {
    handleDbError('createEvidence', err);
  }
}

export async function updateEvidenceVerification(input: {
  workspaceId: number;
  evidenceId: string;
  verificationStatus: EvidenceItem['verificationStatus'];
  uid: string;
  email: string;
}): Promise<EvidenceItem | null> {
  try {
    const [existing] = await db
      .select()
      .from(evidenceItems)
      .where(and(eq(evidenceItems.workspaceId, input.workspaceId), eq(evidenceItems.id, input.evidenceId)))
      .limit(1);
    if (!existing) return null;

    const openContradictions = await db
      .select({ id: evidenceContradictions.id })
      .from(evidenceContradictions)
      .where(
        and(
          eq(evidenceContradictions.workspaceId, input.workspaceId),
          eq(evidenceContradictions.resolutionStatus, 'unresolved'),
          or(
            eq(evidenceContradictions.claimAId, existing.id),
            eq(evidenceContradictions.claimBId, existing.id)
          )
        )
      );

    const existingFactors = (existing.confidenceFactorsJson || {}) as Record<string, number>;
    const extractionReliability =
      typeof existingFactors.extractionReliability === 'number'
        ? existingFactors.extractionReliability
        : 85;

    const nextSubcategory =
      existing.epistemicType === 'FACT' && input.verificationStatus === 'verified'
        ? 'independently_verified_fact'
        : existing.claimSubcategory;

    const factors = calculateConfidenceScore(
      {
        sourceType: existing.sourceType as EvidenceItem['sourceType'],
        publicationDate: existing.publicationDate,
        freshnessPolicyDays: existing.freshnessPolicyDays,
        verificationStatus: input.verificationStatus,
        dependsOnEvidenceIds: existing.dependsOnEvidenceIdsJson || [],
        reviewByDate: existing.reviewByDate,
      },
      openContradictions.length,
      new Date(),
      extractionReliability
    );

    const [updated] = await db
      .update(evidenceItems)
      .set({
        verificationStatus: input.verificationStatus,
        claimSubcategory: nextSubcategory,
        lastVerifiedAt: input.verificationStatus === 'verified' ? new Date() : existing.lastVerifiedAt,
        confidenceScore: factors.computedScore,
        confidenceFactorsJson: factors as unknown as Record<string, number>,
        reliabilityExplanation: formatConfidenceExplanation(factors),
      })
      .where(and(eq(evidenceItems.workspaceId, input.workspaceId), eq(evidenceItems.id, input.evidenceId)))
      .returning();

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'EVIDENCE_VERIFIED',
      entityType: 'evidence',
      entityId: input.evidenceId,
      metadata: {
        verificationStatus: input.verificationStatus,
        newConfidence: factors.computedScore,
        contradictionsCount: openContradictions.length,
      },
    });

    return mapEvidenceRow(updated);
  } catch (err) {
    handleDbError('updateEvidenceVerification', err);
  }
}

export async function updateEvidenceDependencies(input: {
  workspaceId: number;
  evidenceId: string;
  dependsOnEvidenceIds: string[];
  uid: string;
  email: string;
}): Promise<EvidenceItem | null> {
  try {
    const [existing] = await db
      .select()
      .from(evidenceItems)
      .where(and(eq(evidenceItems.workspaceId, input.workspaceId), eq(evidenceItems.id, input.evidenceId)))
      .limit(1);
    if (!existing) return null;

    const candidateIds = Array.from(
      new Set(input.dependsOnEvidenceIds.filter((id) => id && id !== input.evidenceId))
    );
    const validTargets =
      candidateIds.length > 0
        ? await db
            .select({ id: evidenceItems.id })
            .from(evidenceItems)
            .where(
              and(
                eq(evidenceItems.workspaceId, input.workspaceId),
                inArray(evidenceItems.id, candidateIds)
              )
            )
        : [];
    const validatedIds = validTargets.map((t) => t.id);

    const openContradictions = await db
      .select({ id: evidenceContradictions.id })
      .from(evidenceContradictions)
      .where(
        and(
          eq(evidenceContradictions.workspaceId, input.workspaceId),
          eq(evidenceContradictions.resolutionStatus, 'unresolved'),
          or(
            eq(evidenceContradictions.claimAId, existing.id),
            eq(evidenceContradictions.claimBId, existing.id)
          )
        )
      );

    const existingFactors = (existing.confidenceFactorsJson || {}) as Record<string, number>;
    const extractionReliability =
      typeof existingFactors.extractionReliability === 'number'
        ? existingFactors.extractionReliability
        : 85;

    const factors = calculateConfidenceScore(
      {
        sourceType: existing.sourceType as EvidenceItem['sourceType'],
        publicationDate: existing.publicationDate,
        freshnessPolicyDays: existing.freshnessPolicyDays,
        verificationStatus: existing.verificationStatus as EvidenceItem['verificationStatus'],
        dependsOnEvidenceIds: validatedIds,
        reviewByDate: existing.reviewByDate,
      },
      openContradictions.length,
      new Date(),
      extractionReliability
    );

    const [updated] = await db
      .update(evidenceItems)
      .set({
        dependsOnEvidenceIdsJson: validatedIds,
        confidenceScore: factors.computedScore,
        confidenceFactorsJson: factors as unknown as Record<string, number>,
        reliabilityExplanation: formatConfidenceExplanation(factors),
      })
      .where(and(eq(evidenceItems.workspaceId, input.workspaceId), eq(evidenceItems.id, input.evidenceId)))
      .returning();

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'EVIDENCE_DEPENDENCIES_UPDATED',
      entityType: 'evidence',
      entityId: input.evidenceId,
      metadata: {
        dependsOnEvidenceIds: validatedIds,
        newConfidence: factors.computedScore,
      },
    });

    return mapEvidenceRow(updated);
  } catch (err) {
    handleDbError('updateEvidenceDependencies', err);
  }
}

export async function getContradictions(workspaceId: number, decisionId?: string): Promise<EvidenceContradiction[]> {
  try {
    const whereClause = decisionId
      ? and(eq(evidenceContradictions.workspaceId, workspaceId), eq(evidenceContradictions.decisionId, decisionId))
      : eq(evidenceContradictions.workspaceId, workspaceId);

    const [rows, evRows] = await Promise.all([
      db.select().from(evidenceContradictions).where(whereClause).orderBy(desc(evidenceContradictions.createdAt)),
      db
        .select({
          id: evidenceItems.id,
          title: evidenceItems.title,
          extractedClaim: evidenceItems.extractedClaim,
          sourceDocument: evidenceItems.sourceDocument,
        })
        .from(evidenceItems)
        .where(eq(evidenceItems.workspaceId, workspaceId)),
    ]);

    const evMap = new Map(evRows.map((e) => [e.id, e]));

    return rows.map((r) => {
      const a = evMap.get(r.claimAId);
      const b = evMap.get(r.claimBId);
      return {
        id: r.id,
        decisionId: r.decisionId,
        claimAId: r.claimAId,
        claimBId: r.claimBId,
        claimATitle: a?.title,
        claimBTitle: b?.title,
        claimAClaim: a?.extractedClaim,
        claimBClaim: b?.extractedClaim,
        claimASource: a?.sourceDocument,
        claimBSource: b?.sourceDocument,
        metricOrTopic: r.metricOrTopic,
        description: r.description,
        severity: r.severity as EvidenceContradiction['severity'],
        resolutionStatus: r.resolutionStatus as EvidenceContradiction['resolutionStatus'],
        resolutionNote: r.resolutionNote || '',
        resolvedByEmail: r.resolvedByEmail,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } catch (err) {
    handleDbError('getContradictions', err);
  }
}

export async function upsertDetectedContradictions(
  workspaceId: number,
  detected: Omit<EvidenceContradiction, 'id' | 'createdAt'>[]
): Promise<EvidenceContradiction[]> {
  try {
    const existing = await getContradictions(workspaceId);
    const created: EvidenceContradiction[] = [];

    for (const c of detected) {
      const dup = existing.find(
        (e) =>
          (e.claimAId === c.claimAId && e.claimBId === c.claimBId) ||
          (e.claimAId === c.claimBId && e.claimBId === c.claimAId)
      );
      if (dup) continue;

      const id = `contr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const [row] = await db
        .insert(evidenceContradictions)
        .values({
          id,
          workspaceId,
          decisionId: c.decisionId,
          claimAId: c.claimAId,
          claimBId: c.claimBId,
          metricOrTopic: c.metricOrTopic,
          description: c.description,
          severity: c.severity,
          resolutionStatus: 'unresolved',
          resolutionNote: '',
        })
        .returning();

      created.push({
        id: row.id,
        decisionId: row.decisionId,
        claimAId: row.claimAId,
        claimBId: row.claimBId,
        metricOrTopic: row.metricOrTopic,
        description: row.description,
        severity: row.severity as EvidenceContradiction['severity'],
        resolutionStatus: row.resolutionStatus as EvidenceContradiction['resolutionStatus'],
        resolutionNote: row.resolutionNote || '',
        createdAt: row.createdAt.toISOString(),
      });
    }

    return created;
  } catch (err) {
    handleDbError('upsertDetectedContradictions', err);
  }
}

export async function resolveContradiction(input: {
  workspaceId: number;
  contradictionId: string;
  resolutionStatus: EvidenceContradiction['resolutionStatus'];
  resolutionNote: string;
  uid: string;
  email: string;
}): Promise<EvidenceContradiction | null> {
  try {
    const [updated] = await db
      .update(evidenceContradictions)
      .set({
        resolutionStatus: input.resolutionStatus,
        resolutionNote: input.resolutionNote,
        resolvedByEmail: input.email,
      })
      .where(
        and(eq(evidenceContradictions.workspaceId, input.workspaceId), eq(evidenceContradictions.id, input.contradictionId))
      )
      .returning();

    if (!updated) return null;

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'CONTRADICTION_RESOLVED',
      entityType: 'evidence_contradiction',
      entityId: input.contradictionId,
      metadata: { resolutionStatus: input.resolutionStatus, resolutionNote: input.resolutionNote },
    });

    return {
      id: updated.id,
      decisionId: updated.decisionId,
      claimAId: updated.claimAId,
      claimBId: updated.claimBId,
      metricOrTopic: updated.metricOrTopic,
      description: updated.description,
      severity: updated.severity as EvidenceContradiction['severity'],
      resolutionStatus: updated.resolutionStatus as EvidenceContradiction['resolutionStatus'],
      resolutionNote: updated.resolutionNote || '',
      resolvedByEmail: updated.resolvedByEmail,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('resolveContradiction', err);
  }
}

// -------------------------------------------------------------
// INTELLIGENCE GRAPH
// -------------------------------------------------------------

export async function getGraph(workspaceId: number): Promise<{
  entities: GraphEntity[];
  relationships: GraphRelationship[];
}> {
  try {
    const entRows = await db.select().from(graphEntities).where(eq(graphEntities.workspaceId, workspaceId));
    const relRows = await db
      .select()
      .from(graphRelationships)
      .where(eq(graphRelationships.workspaceId, workspaceId));

    return {
      entities: entRows.map((e) => ({
        id: e.id,
        decisionId: e.decisionId,
        label: e.label,
        type: e.type as GraphEntity['type'],
        value: e.value ?? undefined,
        unit: e.unit ?? undefined,
        status: e.status ?? undefined,
        cluster: e.cluster,
        confidence: e.confidence ?? undefined,
        details: e.details ?? undefined,
        x: e.x ?? 450,
        y: e.y ?? 280,
      })),
      relationships: relRows.map((r) => ({
        id: r.id,
        source: r.sourceId,
        target: r.targetId,
        type: r.type as GraphRelationship['type'],
        label: r.label ?? undefined,
        weight: r.weight ?? undefined,
        isDirectional: r.isDirectional,
      })),
    };
  } catch (err) {
    handleDbError('getGraph', err);
  }
}

export async function createGraphEntity(workspaceId: number, entity: Partial<GraphEntity>): Promise<GraphEntity> {
  try {
    const id = `node-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(graphEntities)
      .values({
        id,
        workspaceId,
        decisionId: entity.decisionId || null,
        label: entity.label || 'Intelligence Node',
        type: entity.type || 'research_finding',
        cluster: entity.cluster || 'General',
        value: entity.value ?? null,
        unit: entity.unit ?? null,
        confidence: entity.confidence ?? 85,
        details: entity.details ?? null,
        x: entity.x ?? 450 + Math.round((Math.random() - 0.5) * 160),
        y: entity.y ?? 280 + Math.round((Math.random() - 0.5) * 160),
      })
      .returning();

    return {
      id: row.id,
      decisionId: row.decisionId,
      label: row.label,
      type: row.type as GraphEntity['type'],
      cluster: row.cluster,
      value: row.value ?? undefined,
      unit: row.unit ?? undefined,
      confidence: row.confidence ?? undefined,
      details: row.details ?? undefined,
      x: row.x ?? 450,
      y: row.y ?? 280,
    };
  } catch (err) {
    handleDbError('createGraphEntity', err);
  }
}

export async function createGraphRelationship(
  workspaceId: number,
  rel: Partial<GraphRelationship>
): Promise<GraphRelationship> {
  try {
    const id = `rel-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(graphRelationships)
      .values({
        id,
        workspaceId,
        sourceId: rel.source || '',
        targetId: rel.target || '',
        type: rel.type || 'influences',
        label: rel.label || null,
        weight: rel.weight ?? 1.0,
        isDirectional: rel.isDirectional ?? true,
      })
      .returning();

    return {
      id: row.id,
      source: row.sourceId,
      target: row.targetId,
      type: row.type as GraphRelationship['type'],
      label: row.label ?? undefined,
      weight: row.weight ?? undefined,
      isDirectional: row.isDirectional,
    };
  } catch (err) {
    handleDbError('createGraphRelationship', err);
  }
}

// -------------------------------------------------------------
// AGENT COUNCIL RUNS
// -------------------------------------------------------------

export async function getLatestCouncilRun(workspaceId: number, decisionId: string): Promise<CouncilRun | null> {
  try {
    const [row] = await db
      .select()
      .from(councilRuns)
      .where(and(eq(councilRuns.workspaceId, workspaceId), eq(councilRuns.decisionId, decisionId)))
      .orderBy(desc(councilRuns.createdAt))
      .limit(1);

    if (!row) return null;

    return {
      id: row.id,
      decisionId: row.decisionId,
      timestamp: row.createdAt.toISOString(),
      status: row.status as CouncilRun['status'],
      verdict: row.verdict as CouncilRun['verdict'],
      consensusScore: row.consensusScore,
      areasOfAgreement: (row.areasOfAgreementJson || []) as string[],
      unresolvedUncertainties: row.unresolvedUncertaintiesJson || [],
      disagreements: (row.disagreementsJson || []) as CouncilRun['disagreements'],
      alternatives: (row.alternativesJson || []) as CouncilRun['alternatives'],
      synthesizedRecommendation: row.synthesizedRecommendation,
      findings: (row.findingsJson || []) as CouncilRun['findings'],
      orchestrationStages: (row.orchestrationStagesJson || []) as CouncilRun['orchestrationStages'],
      tokenUsage: row.tokenUsage,
      promptTokens: row.promptTokens,
      outputTokens: row.outputTokens,
      estimatedCostUsd: row.estimatedCostUsd,
      modelUsed: row.modelUsed,
      promptVersion: row.promptVersion,
      sourceMode: row.sourceMode as CouncilRun['sourceMode'],
      executedByEmail: row.executedByEmail,
    };
  } catch (err) {
    handleDbError('getLatestCouncilRun', err);
  }
}

export async function getCouncilRuns(workspaceId: number, decisionId?: string): Promise<CouncilRun[]> {
  try {
    const whereClause = decisionId
      ? and(eq(councilRuns.workspaceId, workspaceId), eq(councilRuns.decisionId, decisionId))
      : eq(councilRuns.workspaceId, workspaceId);

    const rows = await db
      .select()
      .from(councilRuns)
      .where(whereClause)
      .orderBy(desc(councilRuns.createdAt))
      .limit(25);

    return rows.map((row) => ({
      id: row.id,
      decisionId: row.decisionId,
      timestamp: row.createdAt.toISOString(),
      status: row.status as CouncilRun['status'],
      verdict: row.verdict as CouncilRun['verdict'],
      consensusScore: row.consensusScore,
      areasOfAgreement: (row.areasOfAgreementJson || []) as string[],
      unresolvedUncertainties: row.unresolvedUncertaintiesJson || [],
      disagreements: (row.disagreementsJson || []) as CouncilRun['disagreements'],
      alternatives: (row.alternativesJson || []) as CouncilRun['alternatives'],
      synthesizedRecommendation: row.synthesizedRecommendation,
      findings: (row.findingsJson || []) as CouncilRun['findings'],
      orchestrationStages: (row.orchestrationStagesJson || []) as CouncilRun['orchestrationStages'],
      tokenUsage: row.tokenUsage,
      promptTokens: row.promptTokens,
      outputTokens: row.outputTokens,
      estimatedCostUsd: row.estimatedCostUsd,
      modelUsed: row.modelUsed,
      promptVersion: row.promptVersion,
      sourceMode: row.sourceMode as CouncilRun['sourceMode'],
      executedByEmail: row.executedByEmail,
    }));
  } catch (err) {
    handleDbError('getCouncilRuns', err);
  }
}

export async function saveCouncilRun(workspaceId: number, run: CouncilRun): Promise<CouncilRun> {
  try {
    const [row] = await db
      .insert(councilRuns)
      .values({
        id: run.id,
        workspaceId,
        decisionId: run.decisionId,
        status: run.status,
        verdict: run.verdict || 'Proceed with conditions',
        consensusScore: run.consensusScore,
        areasOfAgreementJson: run.areasOfAgreement || [],
        unresolvedUncertaintiesJson: run.unresolvedUncertainties || [],
        disagreementsJson: run.disagreements || [],
        alternativesJson: run.alternatives || [],
        synthesizedRecommendation: run.synthesizedRecommendation,
        findingsJson: run.findings || [],
        orchestrationStagesJson: run.orchestrationStages || [],
        tokenUsage: run.tokenUsage,
        promptTokens: run.promptTokens ?? 0,
        outputTokens: run.outputTokens ?? 0,
        estimatedCostUsd: run.estimatedCostUsd ?? 0,
        modelUsed: run.modelUsed,
        promptVersion: run.promptVersion || 'kairos-council-v2.0',
        sourceMode: run.sourceMode || 'deterministic_fallback',
        executedByEmail: run.executedByEmail || null,
      })
      .returning();

    return {
      ...run,
      timestamp: row.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('saveCouncilRun', err);
  }
}

// -------------------------------------------------------------
// QUANTITATIVE SIMULATION RUNS
// -------------------------------------------------------------

export async function saveSimulationRun(input: {
  workspaceId: number;
  run: Omit<SavedSimulationRun, 'createdAt'>;
}): Promise<SavedSimulationRun> {
  try {
    const [row] = await db
      .insert(simulationRuns)
      .values({
        id: input.run.id,
        workspaceId: input.workspaceId,
        decisionId: input.run.decisionId || null,
        scenarioName: input.run.scenarioName,
        seed: input.run.seed,
        iterations: input.run.iterations,
        modelVersion: input.run.modelVersion,
        paramsJson: input.run.params as unknown as Record<string, unknown>,
        correlationsJson: (input.run.correlations || {}) as Record<string, unknown>,
        distributionsJson: (input.run.distributions || {}) as Record<string, unknown>,
        outputJson: input.run.output as unknown as Record<string, unknown>,
        createdByEmail: input.run.createdByEmail || null,
      })
      .returning();

    return {
      ...input.run,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err) {
    handleDbError('saveSimulationRun', err);
  }
}

export async function getSimulationRuns(workspaceId: number, decisionId?: string): Promise<SavedSimulationRun[]> {
  try {
    const whereClause = decisionId
      ? and(eq(simulationRuns.workspaceId, workspaceId), eq(simulationRuns.decisionId, decisionId))
      : eq(simulationRuns.workspaceId, workspaceId);

    const rows = await db
      .select()
      .from(simulationRuns)
      .where(whereClause)
      .orderBy(desc(simulationRuns.createdAt))
      .limit(25);

    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      scenarioName: r.scenarioName as SavedSimulationRun['scenarioName'],
      seed: r.seed,
      iterations: r.iterations,
      modelVersion: r.modelVersion,
      params: r.paramsJson as unknown as SavedSimulationRun['params'],
      correlations: r.correlationsJson as unknown as SavedSimulationRun['correlations'],
      distributions: r.distributionsJson as unknown as SavedSimulationRun['distributions'],
      output: r.outputJson as unknown as SavedSimulationRun['output'],
      createdByEmail: r.createdByEmail,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getSimulationRuns', err);
  }
}

// -------------------------------------------------------------
// DEPENDENCY NETWORK STATE
// -------------------------------------------------------------

export async function getDependencyState(workspaceId: number): Promise<{
  variables: Record<string, DependencyVariable>;
  impactLog: DependencyImpactAlert[];
}> {
  try {
    const [row] = await db
      .select()
      .from(dependencyStates)
      .where(eq(dependencyStates.workspaceId, workspaceId))
      .limit(1);

    if (!row) {
      const defaults = getDefaultDependencyNetwork();
      await db.insert(dependencyStates).values({
        id: `dep-ws-${workspaceId}`,
        workspaceId,
        decisionId: null,
        variablesJson: defaults,
        impactLogJson: [],
      });
      return { variables: defaults, impactLog: [] };
    }

    return {
      variables: row.variablesJson as Record<string, DependencyVariable>,
      impactLog: (row.impactLogJson || []) as DependencyImpactAlert[],
    };
  } catch (err) {
    handleDbError('getDependencyState', err);
  }
}

export async function saveDependencyState(input: {
  workspaceId: number;
  variables: Record<string, DependencyVariable>;
  impactLog: DependencyImpactAlert[];
}): Promise<void> {
  try {
    await db
      .update(dependencyStates)
      .set({
        variablesJson: input.variables,
        impactLogJson: input.impactLog.slice(0, 20),
        updatedAt: new Date(),
      })
      .where(eq(dependencyStates.workspaceId, input.workspaceId));
  } catch (err) {
    handleDbError('saveDependencyState', err);
  }
}

// -------------------------------------------------------------
// EXECUTION TASKS
// -------------------------------------------------------------

function mapExecutionRow(r: typeof executionTasks.$inferSelect): ExecutionTask {
  const today = new Date().toISOString().split('T')[0];
  const isOverdue = r.stage !== 'completed' && Boolean(r.deadline) && r.deadline < today;
  return {
    id: r.id,
    decisionId: r.decisionId,
    title: r.title,
    description: r.description,
    owner: r.owner,
    deadline: r.deadline,
    stage: r.stage as ExecutionTask['stage'],
    priority: r.priority as ExecutionTask['priority'],
    progressPercentage: r.progressPercentage,
    budgetAllocated: r.budgetAllocated,
    dependencies: r.dependenciesJson || [],
    blockers: r.blockersJson || [],
    comments: (r.commentsJson || []) as ExecutionTask['comments'],
    statusHistory: (r.statusHistoryJson || []) as ExecutionStatusHistoryEntry[],
    completionEvidence: r.completionEvidence || '',
    linkedRecommendation: r.linkedRecommendation,
    isOverdue,
  };
}

export async function getExecutionTasks(workspaceId: number, decisionId?: string): Promise<ExecutionTask[]> {
  try {
    const whereClause =
      decisionId && decisionId !== 'all'
        ? and(eq(executionTasks.workspaceId, workspaceId), eq(executionTasks.decisionId, decisionId))
        : eq(executionTasks.workspaceId, workspaceId);

    const rows = await db
      .select()
      .from(executionTasks)
      .where(whereClause)
      .orderBy(desc(executionTasks.createdAt));

    return rows.map(mapExecutionRow);
  } catch (err) {
    handleDbError('getExecutionTasks', err);
  }
}

export async function createExecutionTask(
  workspaceId: number,
  task: Partial<ExecutionTask> & { changedByEmail?: string }
): Promise<ExecutionTask> {
  try {
    const id = `task-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const initialStage = (task.stage || 'backlog') as ExecutionTask['stage'];
    const initialProgress = Number(task.progressPercentage ?? 0);
    const initialHistory: ExecutionStatusHistoryEntry[] = [
      {
        id: `hist-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        previousStage: initialStage,
        newStage: initialStage,
        previousProgress: initialProgress,
        newProgress: initialProgress,
        note: 'Milestone created',
        changedByEmail: task.changedByEmail || task.owner || 'Execution Lead',
        changedAt: new Date().toISOString(),
      },
    ];

    const [row] = await db
      .insert(executionTasks)
      .values({
        id,
        workspaceId,
        decisionId: task.decisionId || '',
        title: task.title || 'Untitled Execution Milestone',
        description: task.description || '',
        owner: task.owner || 'Execution Lead',
        deadline: task.deadline || '2027-03-31',
        stage: initialStage,
        priority: task.priority || 'high',
        progressPercentage: initialProgress,
        budgetAllocated: Number(task.budgetAllocated ?? 50000),
        dependenciesJson: task.dependencies || [],
        blockersJson: task.blockers || [],
        commentsJson: task.comments || [],
        statusHistoryJson: task.statusHistory && task.statusHistory.length > 0 ? task.statusHistory : initialHistory,
        completionEvidence: task.completionEvidence || '',
        linkedRecommendation: task.linkedRecommendation || 'Council Directive',
      })
      .returning();

    return mapExecutionRow(row);
  } catch (err) {
    handleDbError('createExecutionTask', err);
  }
}

export async function updateExecutionTask(
  workspaceId: number,
  taskId: string,
  updates: Partial<ExecutionTask> & { changedByEmail?: string; statusNote?: string }
): Promise<ExecutionTask | null> {
  try {
    const [existing] = await db
      .select()
      .from(executionTasks)
      .where(and(eq(executionTasks.workspaceId, workspaceId), eq(executionTasks.id, taskId)))
      .limit(1);
    if (!existing) return null;

    const nextStage = (updates.stage ?? existing.stage) as ExecutionTask['stage'];
    const nextProgress =
      updates.progressPercentage !== undefined ? updates.progressPercentage : existing.progressPercentage;
    const prevHistory = ((existing.statusHistoryJson || []) as ExecutionStatusHistoryEntry[]);
    const nextHistory = [...prevHistory];

    const stageChanged = updates.stage !== undefined && updates.stage !== existing.stage;
    const progressChanged =
      updates.progressPercentage !== undefined && updates.progressPercentage !== existing.progressPercentage;
    const evidenceChanged =
      updates.completionEvidence !== undefined && updates.completionEvidence !== existing.completionEvidence;

    if (stageChanged || progressChanged || evidenceChanged || updates.statusNote) {
      nextHistory.unshift({
        id: `hist-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        previousStage: existing.stage as ExecutionTask['stage'],
        newStage: nextStage,
        previousProgress: existing.progressPercentage,
        newProgress: nextProgress,
        note:
          updates.statusNote ||
          (stageChanged
            ? `Stage moved from ${existing.stage} to ${nextStage}`
            : progressChanged
            ? `Progress updated from ${existing.progressPercentage}% to ${nextProgress}%`
            : 'Completion evidence updated'),
        changedByEmail: updates.changedByEmail || 'workspace-member',
        changedAt: new Date().toISOString(),
      });
    }

    const [row] = await db
      .update(executionTasks)
      .set({
        title: updates.title ?? existing.title,
        description: updates.description ?? existing.description,
        owner: updates.owner ?? existing.owner,
        deadline: updates.deadline ?? existing.deadline,
        stage: nextStage,
        priority: updates.priority ?? existing.priority,
        progressPercentage: nextProgress,
        budgetAllocated:
          updates.budgetAllocated !== undefined ? updates.budgetAllocated : existing.budgetAllocated,
        dependenciesJson: updates.dependencies ?? existing.dependenciesJson,
        blockersJson: updates.blockers ?? existing.blockersJson,
        commentsJson: updates.comments ?? existing.commentsJson,
        statusHistoryJson: nextHistory.slice(0, 40),
        completionEvidence:
          updates.completionEvidence !== undefined ? updates.completionEvidence : existing.completionEvidence,
        updatedAt: new Date(),
      })
      .where(and(eq(executionTasks.workspaceId, workspaceId), eq(executionTasks.id, taskId)))
      .returning();

    return mapExecutionRow(row);
  } catch (err) {
    handleDbError('updateExecutionTask', err);
  }
}

// -------------------------------------------------------------
// REALITY MONITOR
// -------------------------------------------------------------

export async function getRealityMetrics(workspaceId: number, decisionId?: string): Promise<RealityMetricTracking[]> {
  try {
    const whereClause =
      decisionId && decisionId !== 'all'
        ? and(eq(realityMetrics.workspaceId, workspaceId), eq(realityMetrics.decisionId, decisionId))
        : eq(realityMetrics.workspaceId, workspaceId);

    const rows = await db
      .select()
      .from(realityMetrics)
      .where(whereClause)
      .orderBy(desc(realityMetrics.createdAt));

    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      metricName: r.metricName,
      category: r.category as RealityMetricTracking['category'],
      predictedValue: r.predictedValue,
      actualValue: r.actualValue,
      absoluteError: r.absoluteError,
      variancePct: r.variancePct,
      forecastBias: r.forecastBias as RealityMetricTracking['forecastBias'],
      unit: r.unit,
      observationDate: r.observationDate,
      reportingPeriod: r.reportingPeriod || 'Monthly',
      source: r.source || 'Internal Telemetry',
      verificationStatus: r.verificationStatus as RealityMetricTracking['verificationStatus'],
      status: r.status as RealityMetricTracking['status'],
      rootCauseCategory: (r.rootCauseCategory || 'market_conditions') as RealityMetricTracking['rootCauseCategory'],
      rootCauseAnalysis: r.rootCauseAnalysis,
      assumptionAccuracyRating: r.assumptionAccuracyRating,
      lessonLearned: r.lessonLearned,
      recordedByEmail: r.recordedByEmail,
    }));
  } catch (err) {
    handleDbError('getRealityMetrics', err);
  }
}

export async function createRealityMetric(
  workspaceId: number,
  obs: RealityMetricTracking & { recordedByEmail?: string }
): Promise<RealityMetricTracking> {
  try {
    const id = obs.id || `real-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(realityMetrics)
      .values({
        id,
        workspaceId,
        decisionId: obs.decisionId,
        metricName: obs.metricName,
        category: obs.category,
        predictedValue: obs.predictedValue,
        actualValue: obs.actualValue,
        absoluteError: obs.absoluteError ?? Math.abs(obs.actualValue - obs.predictedValue),
        variancePct: obs.variancePct,
        forecastBias: obs.forecastBias || 'calibrated',
        unit: obs.unit,
        observationDate: obs.observationDate,
        reportingPeriod: obs.reportingPeriod || 'Monthly',
        source: obs.source || 'Internal Telemetry',
        verificationStatus: obs.verificationStatus || 'verified',
        status: obs.status,
        rootCauseCategory: obs.rootCauseCategory || 'market_conditions',
        rootCauseAnalysis: obs.rootCauseAnalysis,
        assumptionAccuracyRating: obs.assumptionAccuracyRating,
        lessonLearned: obs.lessonLearned,
        recordedByEmail: obs.recordedByEmail || null,
      })
      .returning();

    return {
      ...obs,
      id: row.id,
    };
  } catch (err) {
    handleDbError('createRealityMetric', err);
  }
}

// -------------------------------------------------------------
// BOARD APPROVALS & VOTES
// -------------------------------------------------------------

export async function getApprovals(workspaceId: number, decisionId?: string): Promise<ApprovalRecord[]> {
  try {
    const whereClause = decisionId
      ? and(eq(approvals.workspaceId, workspaceId), eq(approvals.decisionId, decisionId))
      : eq(approvals.workspaceId, workspaceId);

    const rows = await db
      .select()
      .from(approvals)
      .where(whereClause)
      .orderBy(desc(approvals.createdAt));

    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      decisionTitle: r.decisionTitle,
      decisionVersion: r.decisionVersion,
      requestedByEmail: r.requestedByEmail,
      approverName: r.approverName,
      approverTitle: r.approverTitle,
      approverEmail: r.approverEmail,
      approvedAt: r.approvedAt,
      status: r.status as ApprovalRecord['status'],
      quorumRequired: r.quorumRequired,
      votes: (r.votesJson || []) as ApprovalRecord['votes'],
      digitalSignature: r.digitalSignature,
      conditionsImposed: r.conditionsImposedJson || [],
      executiveMemo: r.executiveMemo,
    }));
  } catch (err) {
    handleDbError('getApprovals', err);
  }
}

export async function saveApprovalRecord(workspaceId: number, record: ApprovalRecord): Promise<ApprovalRecord> {
  try {
    const existing = await db
      .select()
      .from(approvals)
      .where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.id, record.id)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(approvals)
        .set({
          status: record.status,
          votesJson: record.votes || [],
          conditionsImposedJson: record.conditionsImposed || [],
          executiveMemo: record.executiveMemo,
          digitalSignature: record.digitalSignature,
          approvedAt: record.approvedAt,
          approverName: record.approverName,
          approverTitle: record.approverTitle,
          approverEmail: record.approverEmail || null,
          quorumRequired: record.quorumRequired ?? 1,
        })
        .where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.id, record.id)));
      return record;
    }

    await db.insert(approvals).values({
      id: record.id,
      workspaceId,
      decisionId: record.decisionId,
      decisionTitle: record.decisionTitle,
      decisionVersion: record.decisionVersion ?? 1,
      requestedByEmail: record.requestedByEmail || null,
      approverName: record.approverName,
      approverTitle: record.approverTitle,
      approverEmail: record.approverEmail || null,
      status: record.status,
      quorumRequired: record.quorumRequired ?? 1,
      votesJson: record.votes || [],
      conditionsImposedJson: record.conditionsImposed || [],
      executiveMemo: record.executiveMemo,
      digitalSignature: record.digitalSignature,
      approvedAt: record.approvedAt,
    });
    return record;
  } catch (err) {
    handleDbError('saveApprovalRecord', err);
  }
}

// -------------------------------------------------------------
// SYSTEM SETTINGS & MODEL CONFIG HISTORY
// -------------------------------------------------------------

export async function getSystemSettings(workspaceId: number): Promise<SystemSettingsRecord> {
  try {
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.workspaceId, workspaceId))
      .limit(1);

    if (!row) {
      const [created] = await db
        .insert(systemSettings)
        .values({
          id: `settings-ws-${workspaceId}`,
          workspaceId,
          activeModel: 'gemini-4-hydrogen',
          allowFallback: true,
          requireDualApproval: false,
          preventSelfApproval: true,
          freshnessThresholdDays: 180,
          categoryFreshnessPoliciesJson: {},
        })
        .returning();

      return {
        id: created.id,
        workspaceId: created.workspaceId,
        activeModel: created.activeModel,
        allowFallback: created.allowFallback,
        requireDualApproval: created.requireDualApproval,
        preventSelfApproval: created.preventSelfApproval,
        freshnessThresholdDays: created.freshnessThresholdDays,
        categoryFreshnessPolicies: created.categoryFreshnessPoliciesJson || {},
        updatedByEmail: created.updatedByEmail,
        updatedAt: created.updatedAt.toISOString(),
      };
    }

    return {
      id: row.id,
      workspaceId: row.workspaceId,
      activeModel: row.activeModel,
      allowFallback: row.allowFallback,
      requireDualApproval: row.requireDualApproval,
      preventSelfApproval: row.preventSelfApproval,
      freshnessThresholdDays: row.freshnessThresholdDays,
      categoryFreshnessPolicies: row.categoryFreshnessPoliciesJson || {},
      updatedByEmail: row.updatedByEmail,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (err) {
    handleDbError('getSystemSettings', err);
  }
}

export async function updateSystemSettings(input: {
  workspaceId: number;
  uid: string;
  email: string;
  updates: Partial<SystemSettingsRecord>;
}): Promise<SystemSettingsRecord> {
  try {
    const current = await getSystemSettings(input.workspaceId);
    const nextModel = input.updates.activeModel ?? current.activeModel;
    const nextCategoryPolicies =
      input.updates.categoryFreshnessPolicies ?? current.categoryFreshnessPolicies ?? {};

    const [updated] = await db
      .update(systemSettings)
      .set({
        activeModel: nextModel,
        allowFallback: input.updates.allowFallback ?? current.allowFallback,
        requireDualApproval: input.updates.requireDualApproval ?? current.requireDualApproval,
        preventSelfApproval: input.updates.preventSelfApproval ?? current.preventSelfApproval,
        freshnessThresholdDays: input.updates.freshnessThresholdDays ?? current.freshnessThresholdDays,
        categoryFreshnessPoliciesJson: nextCategoryPolicies,
        updatedByEmail: input.email,
        updatedAt: new Date(),
      })
      .where(eq(systemSettings.workspaceId, input.workspaceId))
      .returning();

    if (nextModel !== current.activeModel) {
      await db.insert(modelConfigHistory).values({
        workspaceId: input.workspaceId,
        previousModel: current.activeModel,
        newModel: nextModel,
        changedByEmail: input.email,
      });
    }

    await appendAuditEvent({
      workspaceId: input.workspaceId,
      userUid: input.uid,
      userEmail: input.email,
      action: 'SETTINGS_UPDATED',
      entityType: 'system_settings',
      entityId: updated.id,
      metadata: {
        activeModel: updated.activeModel,
        requireDualApproval: updated.requireDualApproval,
        preventSelfApproval: updated.preventSelfApproval,
      },
    });

    return {
      id: updated.id,
      workspaceId: updated.workspaceId,
      activeModel: updated.activeModel,
      allowFallback: updated.allowFallback,
      requireDualApproval: updated.requireDualApproval,
      preventSelfApproval: updated.preventSelfApproval,
      freshnessThresholdDays: updated.freshnessThresholdDays,
      categoryFreshnessPolicies: updated.categoryFreshnessPoliciesJson || {},
      updatedByEmail: updated.updatedByEmail,
      updatedAt: updated.updatedAt.toISOString(),
    };
  } catch (err) {
    handleDbError('updateSystemSettings', err);
  }
}

export async function getModelConfigHistory(workspaceId: number): Promise<ModelConfigHistoryRecord[]> {
  try {
    const rows = await db
      .select()
      .from(modelConfigHistory)
      .where(eq(modelConfigHistory.workspaceId, workspaceId))
      .orderBy(desc(modelConfigHistory.createdAt))
      .limit(20);

    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      previousModel: r.previousModel,
      newModel: r.newModel,
      changedByEmail: r.changedByEmail,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    handleDbError('getModelConfigHistory', err);
  }
}
