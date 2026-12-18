/**
 * KAIROS v1.0 // Authentication & Role-Based Access Control (RBAC) Middleware
 */

import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { PermissionAction, SystemSettingsRecord, WorkspaceRole } from '../types/kairos.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  workspaceId?: number;
  workspaceRole?: WorkspaceRole;
  dbUserId?: number;
}

export const WORKSPACE_ROLES: readonly WorkspaceRole[] = [
  'owner',
  'admin',
  'executive',
  'analyst',
  'researcher',
  'reviewer',
  'observer',
] as const;

export function isValidWorkspaceRole(role: unknown): role is WorkspaceRole {
  return typeof role === 'string' && (WORKSPACE_ROLES as readonly string[]).includes(role);
}

const ROLE_PERMISSIONS: Record<WorkspaceRole, PermissionAction[]> = {
  owner: [
    'decision:create',
    'decision:edit',
    'decision:transition',
    'decision:delete',
    'evidence:create',
    'evidence:verify',
    'evidence:upload',
    'council:execute',
    'simulation:run',
    'dependency:modify',
    'approval:vote',
    'execution:edit',
    'reality:record',
    'workspace:manage',
    'settings:manage',
    'audit:verify',
  ],
  admin: [
    'decision:create',
    'decision:edit',
    'decision:transition',
    'decision:delete',
    'evidence:create',
    'evidence:verify',
    'evidence:upload',
    'council:execute',
    'simulation:run',
    'dependency:modify',
    'approval:vote',
    'execution:edit',
    'reality:record',
    'workspace:manage',
    'settings:manage',
    'audit:verify',
  ],
  executive: [
    'decision:create',
    'decision:edit',
    'decision:transition',
    'evidence:create',
    'evidence:verify',
    'evidence:upload',
    'council:execute',
    'simulation:run',
    'dependency:modify',
    'approval:vote',
    'execution:edit',
    'reality:record',
    'audit:verify',
  ],
  analyst: [
    'decision:create',
    'decision:edit',
    'decision:transition',
    'evidence:create',
    'evidence:upload',
    'council:execute',
    'simulation:run',
    'dependency:modify',
    'execution:edit',
    'reality:record',
  ],
  researcher: [
    'evidence:create',
    'evidence:verify',
    'evidence:upload',
    'council:execute',
    'reality:record',
  ],
  reviewer: [
    'evidence:verify',
    'approval:vote',
    'audit:verify',
  ],
  observer: [],
};

export function hasPermission(role: WorkspaceRole, permission: PermissionAction): boolean {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

export function hasAnyPermission(role: WorkspaceRole, permissions: PermissionAction[]): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

export function getPermissionsForRole(role: WorkspaceRole): PermissionAction[] {
  return ROLE_PERMISSIONS[role] || [];
}

/**
 * Enforces owner privilege-escalation protection and last-owner retention rules.
 */
export function evaluateRoleAssignmentPolicy(input: {
  actorRole: WorkspaceRole;
  targetCurrentRole?: WorkspaceRole | null;
  newRole: unknown;
  currentOwnerCount: number;
}): { allowed: boolean; statusCode?: number; error?: string } {
  if (!isValidWorkspaceRole(input.newRole)) {
    return {
      allowed: false,
      statusCode: 400,
      error: `Invalid RBAC role. Allowed roles: ${WORKSPACE_ROLES.join(', ')}.`,
    };
  }

  if (!hasPermission(input.actorRole, 'workspace:manage')) {
    return {
      allowed: false,
      statusCode: 403,
      error: `Forbidden: Role "${input.actorRole}" lacks required permission "workspace:manage".`,
    };
  }

  if (input.newRole === 'owner' && input.actorRole !== 'owner') {
    return {
      allowed: false,
      statusCode: 403,
      error: 'Forbidden: Only an existing workspace owner can assign the owner role.',
    };
  }

  if (input.targetCurrentRole === 'owner' && input.actorRole !== 'owner') {
    return {
      allowed: false,
      statusCode: 403,
      error: 'Forbidden: Only a workspace owner can modify or demote an existing owner.',
    };
  }

  if (
    input.targetCurrentRole === 'owner' &&
    input.newRole !== 'owner' &&
    input.currentOwnerCount <= 1
  ) {
    return {
      allowed: false,
      statusCode: 400,
      error: 'Cannot demote the last remaining workspace owner.',
    };
  }

  return { allowed: true };
}

/**
 * Prevents non-owner admins or unauthorized users from weakening board approval governance settings.
 */
export function evaluateSettingsGovernancePolicy(input: {
  actorRole: WorkspaceRole;
  current: Pick<SystemSettingsRecord, 'preventSelfApproval' | 'requireDualApproval'>;
  updates: Partial<Pick<SystemSettingsRecord, 'preventSelfApproval' | 'requireDualApproval'>>;
}): { allowed: boolean; statusCode?: number; error?: string } {
  if (!hasPermission(input.actorRole, 'settings:manage')) {
    return {
      allowed: false,
      statusCode: 403,
      error: `Forbidden: Role "${input.actorRole}" lacks required permission "settings:manage".`,
    };
  }

  const changingSelfApproval =
    input.updates.preventSelfApproval !== undefined &&
    input.updates.preventSelfApproval !== input.current.preventSelfApproval;
  const changingDualApproval =
    input.updates.requireDualApproval !== undefined &&
    input.updates.requireDualApproval !== input.current.requireDualApproval;

  if ((changingSelfApproval || changingDualApproval) && input.actorRole !== 'owner') {
    return {
      allowed: false,
      statusCode: 403,
      error:
        'Forbidden: Only a workspace owner can modify governance protection policies (preventSelfApproval / requireDualApproval).',
    };
  }

  return { allowed: true };
}

export type VerifyIdTokenFn = (token: string, checkRevoked?: boolean) => Promise<DecodedIdToken>;

export async function verifyBearerToken(
  authHeader: string | undefined,
  verifyFn: VerifyIdTokenFn = (token, checkRevoked) => adminAuth.verifyIdToken(token, checkRevoked)
): Promise<{ ok: true; user: DecodedIdToken } | { ok: false; statusCode: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, statusCode: 401, error: 'Unauthorized: Missing bearer token' };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { ok: false, statusCode: 401, error: 'Unauthorized: Empty token' };
  }

  try {
    const decoded = await verifyFn(token, true);
    return { ok: true, user: decoded };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (code === 'auth/id-token-revoked') {
      return { ok: false, statusCode: 401, error: 'Unauthorized: Token has been revoked' };
    }
    if (code === 'auth/id-token-expired') {
      return { ok: false, statusCode: 401, error: 'Unauthorized: Token has expired' };
    }
    if (code === 'auth/user-disabled') {
      return { ok: false, statusCode: 401, error: 'Unauthorized: Account has been disabled' };
    }
    return { ok: false, statusCode: 401, error: 'Unauthorized: Invalid or expired token' };
  }
}

export function createRequireAuth(
  verifyFn: VerifyIdTokenFn = (token, checkRevoked) => adminAuth.verifyIdToken(token, checkRevoked)
) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const result = await verifyBearerToken(req.headers.authorization, verifyFn);
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    req.user = result.user;
    next();
  };
}

export const requireAuth = createRequireAuth();
