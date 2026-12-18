import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  evaluateRoleAssignmentPolicy,
  evaluateSettingsGovernancePolicy,
  hasPermission,
  isValidWorkspaceRole,
  verifyBearerToken,
} from '../middleware/auth.ts';
import { PolicyError, planInvitationReconciliation } from '../db/repository.ts';
import type * as repoModule from '../db/repository.ts';
import type {
  ApprovalRecord,
  Decision,
  SystemSettingsRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceSummary,
} from '../types/kairos.ts';

process.env.KAIROS_NO_LISTEN = '1';

const { createKairosApp } = await import('../../server.ts');

interface TokenActor {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  role: WorkspaceRole;
}

function makeDecodedToken(actor: TokenActor): DecodedIdToken {
  return {
    uid: actor.uid,
    email: actor.email,
    email_verified: actor.emailVerified,
    name: actor.name,
    aud: 'kairos-test',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/kairos-test',
    sub: actor.uid,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
  };
}

function createHarness() {
  const workspaceId = 101;
  const revokedTokens = new Set<string>();
  const revokedUids = new Set<string>();
  const revokeCalls: string[] = [];
  const getOrCreateCalls: Array<{ uid: string; email: string; displayName?: string; emailVerified?: boolean }> = [];

  const actors: Record<string, TokenActor> = {
    'tok-owner': {
      uid: 'uid-owner',
      email: 'owner@acme.com',
      emailVerified: true,
      name: 'Workspace Owner',
      role: 'owner',
    },
    'tok-admin': {
      uid: 'uid-admin',
      email: 'admin@acme.com',
      emailVerified: true,
      name: 'Workspace Admin',
      role: 'admin',
    },
    'tok-analyst': {
      uid: 'uid-analyst',
      email: 'analyst@acme.com',
      emailVerified: true,
      name: 'Lead Analyst',
      role: 'analyst',
    },
    'tok-reviewer': {
      uid: 'uid-reviewer',
      email: 'reviewer@acme.com',
      emailVerified: true,
      name: 'Board Reviewer',
      role: 'reviewer',
    },
    'tok-observer': {
      uid: 'uid-observer',
      email: 'observer@acme.com',
      emailVerified: true,
      name: 'External Observer',
      role: 'observer',
    },
    'tok-unverified': {
      uid: 'uid-unverified',
      email: 'invitee@acme.com',
      emailVerified: false,
      name: 'Unverified User',
      role: 'analyst',
    },
  };

  let members: WorkspaceMemberRecord[] = [
    {
      id: 1,
      userId: 1,
      uid: 'uid-owner',
      email: 'owner@acme.com',
      displayName: 'Workspace Owner',
      role: 'owner',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 2,
      userId: 2,
      uid: 'uid-admin',
      email: 'admin@acme.com',
      displayName: 'Workspace Admin',
      role: 'admin',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 3,
      userId: 3,
      uid: 'uid-analyst',
      email: 'analyst@acme.com',
      displayName: 'Lead Analyst',
      role: 'analyst',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  let settings: SystemSettingsRecord = {
    id: 'settings-ws-101',
    workspaceId,
    activeModel: 'gemini-4-hydrogen',
    allowFallback: true,
    requireDualApproval: false,
    preventSelfApproval: true,
    freshnessThresholdDays: 180,
    updatedByEmail: 'owner@acme.com',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const decisionsList: Decision[] = [
    {
      id: 'dec-draft',
      workspaceId,
      code: 'DEC-2026-001',
      title: 'Draft Proposal',
      problemStatement: 'Evaluate early market entry',
      organization: 'Acme Corp',
      industry: 'Enterprise',
      geographicScope: 'APAC',
      decisionOwner: 'admin@acme.com',
      strategicObjective: 'Test',
      capitalAllocation: 500000,
      budget: 500000,
      timeHorizonMonths: 12,
      riskTolerance: 'calculated',
      constraints: [],
      objectives: [],
      successCriteria: [],
      tags: [],
      status: 'draft',
      version: 1,
      createdByUid: 'uid-admin',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'dec-rec',
      workspaceId,
      code: 'DEC-2026-002',
      title: 'Recommended Expansion',
      problemStatement: 'Expand cloud hub',
      organization: 'Acme Corp',
      industry: 'Enterprise',
      geographicScope: 'APAC',
      decisionOwner: 'admin@acme.com',
      strategicObjective: 'Scale',
      capitalAllocation: 1200000,
      budget: 1200000,
      timeHorizonMonths: 24,
      riskTolerance: 'calculated',
      constraints: [],
      objectives: [],
      successCriteria: [],
      tags: [],
      status: 'recommended',
      version: 2,
      createdByUid: 'uid-admin',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  ];

  const approvalsMap = new Map<string, ApprovalRecord[]>();
  const auditLog: Array<Record<string, unknown>> = [];

  const fakeRepo = {
    PolicyError,
    async getOrCreateUserAndWorkspaces(
      uid: string,
      email: string,
      displayName?: string,
      emailVerified: boolean = false
    ) {
      getOrCreateCalls.push({ uid, email, displayName, emailVerified });
      const actor = Object.values(actors).find((a) => a.uid === uid);
      const role = actor?.role || 'analyst';
      const wsSummary: WorkspaceSummary = {
        id: workspaceId,
        organizationId: 10,
        organizationName: 'Acme Corp',
        name: 'Acme Executive Workspace',
        description: 'Primary tenant',
        role,
        isDemo: false,
      };
      return {
        dbUser: {
          id: 99,
          uid,
          email,
          displayName: displayName || email.split('@')[0],
        },
        workspaces: [wsSummary],
      };
    },
    async createWorkspaceForUser(input: { name: string }) {
      return {
        id: 202,
        organizationId: 10,
        organizationName: 'Acme Corp',
        name: input.name,
        description: '',
        role: 'owner' as WorkspaceRole,
        isDemo: false,
      };
    },
    async getWorkspaceMembers() {
      return members;
    },
    async inviteMemberByEmail(input: {
      workspaceId: number;
      email: string;
      role: WorkspaceRole;
      actorRole: WorkspaceRole;
    }) {
      const ownerCount = members.filter((m) => m.role === 'owner').length;
      const existing = members.find((m) => m.email.toLowerCase() === input.email.toLowerCase());
      const policy = evaluateRoleAssignmentPolicy({
        actorRole: input.actorRole,
        targetCurrentRole: existing?.role ?? null,
        newRole: input.role,
        currentOwnerCount: ownerCount,
      });
      if (!policy.allowed) {
        throw new PolicyError(policy.statusCode || 403, policy.error || 'Forbidden');
      }
      if (existing) {
        existing.role = input.role;
        return existing;
      }
      const created: WorkspaceMemberRecord = {
        id: members.length + 1,
        userId: members.length + 1,
        uid: `invited-test-${members.length + 1}`,
        email: input.email.toLowerCase(),
        displayName: input.email.split('@')[0],
        role: input.role,
        createdAt: new Date().toISOString(),
      };
      members.push(created);
      return created;
    },
    async updateMemberRole(
      _wsId: number,
      membershipId: number,
      role: WorkspaceRole,
      actorRole: WorkspaceRole
    ) {
      const target = members.find((m) => m.id === membershipId);
      if (!target) return null;
      const ownerCount = members.filter((m) => m.role === 'owner').length;
      const policy = evaluateRoleAssignmentPolicy({
        actorRole,
        targetCurrentRole: target.role,
        newRole: role,
        currentOwnerCount: ownerCount,
      });
      if (!policy.allowed) {
        throw new PolicyError(policy.statusCode || 403, policy.error || 'Forbidden');
      }
      target.role = role;
      return target;
    },
    async appendAuditEvent(evt: Record<string, unknown>) {
      auditLog.push(evt);
      return {
        id: `evt-${auditLog.length}`,
        workspaceId,
        userUid: String(evt.userUid || ''),
        userEmail: String(evt.userEmail || ''),
        action: String(evt.action || ''),
        entityType: String(evt.entityType || ''),
        entityId: String(evt.entityId || ''),
        metadata: (evt.metadata as Record<string, unknown>) || {},
        prevHash: 'GENESIS',
        eventHash: 'hash',
        createdAt: new Date().toISOString(),
      };
    },
    async getAuditEvents() {
      return [];
    },
    async verifyWorkspaceAuditChain() {
      return { valid: true, totalEvents: 0, checkedAt: new Date().toISOString() };
    },
    async getDecisions() {
      return decisionsList;
    },
    async getDecisionById(_wsId: number, decisionId: string) {
      return decisionsList.find((d) => d.id === decisionId) || null;
    },
    async updateDecision(input: { decisionId: string; updates: Partial<Decision> }) {
      const target = decisionsList.find((d) => d.id === input.decisionId);
      if (!target) return null;
      Object.assign(target, input.updates);
      return target;
    },
    async getEvidence() {
      return [];
    },
    async upsertDetectedContradictions() {
      return [];
    },
    async getContradictions() {
      return [];
    },
    async markNotificationRead() {},
    async markAllNotificationsRead() {},
    async getSystemSettings() {
      return settings;
    },
    async updateSystemSettings(input: { updates: Partial<SystemSettingsRecord>; email: string }) {
      settings = {
        ...settings,
        activeModel: input.updates.activeModel ?? settings.activeModel,
        allowFallback: input.updates.allowFallback ?? settings.allowFallback,
        requireDualApproval: input.updates.requireDualApproval ?? settings.requireDualApproval,
        preventSelfApproval: input.updates.preventSelfApproval ?? settings.preventSelfApproval,
        freshnessThresholdDays: input.updates.freshnessThresholdDays ?? settings.freshnessThresholdDays,
        updatedByEmail: input.email,
        updatedAt: new Date().toISOString(),
      };
      return settings;
    },
    async getApprovals(_wsId: number, decisionId: string) {
      return approvalsMap.get(decisionId) || [];
    },
    async saveApprovalRecord(_wsId: number, record: ApprovalRecord) {
      approvalsMap.set(record.decisionId, [record]);
      return record;
    },
  };

  const verifyIdToken = async (token: string, checkRevoked?: boolean): Promise<DecodedIdToken> => {
    assert.equal(checkRevoked, true, 'verifyIdToken must always be called with checkRevoked = true');
    if (token === 'tok-expired') {
      const err = Object.assign(new Error('Token expired'), { code: 'auth/id-token-expired' });
      throw err;
    }
    if (token === 'tok-revoked' || revokedTokens.has(token)) {
      const err = Object.assign(new Error('Token revoked'), { code: 'auth/id-token-revoked' });
      throw err;
    }
    const actor = actors[token];
    if (!actor) {
      const err = Object.assign(new Error('Invalid token'), { code: 'auth/argument-error' });
      throw err;
    }
    if (revokedUids.has(actor.uid)) {
      const err = Object.assign(new Error('Token revoked for uid'), { code: 'auth/id-token-revoked' });
      throw err;
    }
    return makeDecodedToken(actor);
  };

  const revokeRefreshTokens = async (uid: string) => {
    revokeCalls.push(uid);
    revokedUids.add(uid);
  };

  const app = createKairosApp({
    verifyIdToken,
    revokeRefreshTokens,
    repo: fakeRepo as unknown as typeof repoModule,
    checkDbHealth: async () => true,
  });

  return {
    app,
    getOrCreateCalls,
    revokeCalls,
    revokedTokens,
    revokedUids,
    getSettings: () => settings,
    getMembers: () => members,
  };
}

async function withServer(
  app: ReturnType<typeof createKairosApp>,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

async function jsonReq(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: unknown
): Promise<{ status: number; json: Record<string, unknown> | unknown[] }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as Record<string, unknown> | unknown[];
  return { status: res.status, json };
}

// ---------------------------------------------------------------------------
// UNIT TESTS — PURE POLICY & RECONCILIATION LOGIC
// ---------------------------------------------------------------------------

test('Repair 1 Unit: role validation and owner privilege escalation policy', () => {
  assert.equal(isValidWorkspaceRole('owner'), true);
  assert.equal(isValidWorkspaceRole('observer'), true);
  assert.equal(isValidWorkspaceRole('superadmin'), false);
  assert.equal(isValidWorkspaceRole(''), false);

  // Admin cannot assign owner role
  const adminAssignOwner = evaluateRoleAssignmentPolicy({
    actorRole: 'admin',
    targetCurrentRole: 'analyst',
    newRole: 'owner',
    currentOwnerCount: 1,
  });
  assert.equal(adminAssignOwner.allowed, false);
  assert.equal(adminAssignOwner.statusCode, 403);

  // Admin cannot demote an existing owner
  const adminDemoteOwner = evaluateRoleAssignmentPolicy({
    actorRole: 'admin',
    targetCurrentRole: 'owner',
    newRole: 'admin',
    currentOwnerCount: 2,
  });
  assert.equal(adminDemoteOwner.allowed, false);
  assert.equal(adminDemoteOwner.statusCode, 403);

  // Owner cannot demote the last remaining owner
  const lastOwnerDemote = evaluateRoleAssignmentPolicy({
    actorRole: 'owner',
    targetCurrentRole: 'owner',
    newRole: 'admin',
    currentOwnerCount: 1,
  });
  assert.equal(lastOwnerDemote.allowed, false);
  assert.equal(lastOwnerDemote.statusCode, 400);

  // Owner can promote admin to owner and demote when >=2 owners exist
  const ownerPromote = evaluateRoleAssignmentPolicy({
    actorRole: 'owner',
    targetCurrentRole: 'admin',
    newRole: 'owner',
    currentOwnerCount: 1,
  });
  assert.equal(ownerPromote.allowed, true);

  const ownerDemoteSecond = evaluateRoleAssignmentPolicy({
    actorRole: 'owner',
    targetCurrentRole: 'owner',
    newRole: 'admin',
    currentOwnerCount: 2,
  });
  assert.equal(ownerDemoteSecond.allowed, true);

  // Non-manager cannot assign any role
  const analystAssign = evaluateRoleAssignmentPolicy({
    actorRole: 'analyst',
    targetCurrentRole: 'observer',
    newRole: 'reviewer',
    currentOwnerCount: 1,
  });
  assert.equal(analystAssign.allowed, false);
  assert.equal(analystAssign.statusCode, 403);
});

test('Repair 2 Unit: verified invitation reconciliation prevents duplicates, orphans, and unverified linking', () => {
  // 1. Verified Google login matches pending invited-* record -> link in place
  const linkPlan = planInvitationReconciliation({
    uid: 'google-uid-42',
    email: 'invitee@acme.com',
    emailVerified: true,
    uidUser: null,
    emailUsers: [{ id: 12, uid: 'invited-abc123', email: 'invitee@acme.com', displayName: 'invitee' }],
  });
  assert.deepEqual(linkPlan, {
    action: 'link_invited_user',
    primaryUserId: 12,
    duplicateInvitedIds: [],
  });

  // 2. Multiple stale invited-* records for same email -> link first and consolidate duplicates
  const dedupPlan = planInvitationReconciliation({
    uid: 'google-uid-42',
    email: 'invitee@acme.com',
    emailVerified: true,
    uidUser: null,
    emailUsers: [
      { id: 12, uid: 'invited-first', email: 'invitee@acme.com', displayName: 'invitee' },
      { id: 19, uid: 'invited-second', email: 'invitee@acme.com', displayName: 'invitee' },
    ],
  });
  assert.deepEqual(dedupPlan, {
    action: 'link_invited_user',
    primaryUserId: 12,
    duplicateInvitedIds: [19],
  });

  // 3. Existing real user receives a workspace invite (or stray invited-* row) -> merge into uidUser
  const mergePlan = planInvitationReconciliation({
    uid: 'google-uid-42',
    email: 'invitee@acme.com',
    emailVerified: true,
    uidUser: { id: 5, uid: 'google-uid-42', email: 'invitee@acme.com', displayName: 'Invitee' },
    emailUsers: [
      { id: 5, uid: 'google-uid-42', email: 'invitee@acme.com', displayName: 'Invitee' },
      { id: 21, uid: 'invited-late', email: 'invitee@acme.com', displayName: 'invitee' },
    ],
  });
  assert.deepEqual(mergePlan, {
    action: 'merge_into_uid_user',
    primaryUserId: 5,
    duplicateInvitedIds: [21],
  });

  // 4. Unverified email MUST NEVER link to an existing invited-* record
  const unverifiedPlan = planInvitationReconciliation({
    uid: 'attacker-uid',
    email: 'invitee@acme.com',
    emailVerified: false,
    uidUser: null,
    emailUsers: [{ id: 12, uid: 'invited-abc123', email: 'invitee@acme.com', displayName: 'invitee' }],
  });
  assert.equal(unverifiedPlan.action, 'create_new_user');

  // 5. Cross-account conflict: another real Firebase UID already holds that email -> block hijack
  const conflictPlan = planInvitationReconciliation({
    uid: 'other-google-uid',
    email: 'owner@acme.com',
    emailVerified: true,
    uidUser: null,
    emailUsers: [{ id: 1, uid: 'real-owner-uid', email: 'owner@acme.com', displayName: 'Owner' }],
  });
  assert.equal(conflictPlan.action, 'conflict_real_uid');
});

test('Repair 4 Unit: governance policy blocks non-owner admins from disabling self-approval or dual-approval', () => {
  const current = { preventSelfApproval: true, requireDualApproval: false };

  const adminDisableSelfApproval = evaluateSettingsGovernancePolicy({
    actorRole: 'admin',
    current,
    updates: { preventSelfApproval: false },
  });
  assert.equal(adminDisableSelfApproval.allowed, false);
  assert.equal(adminDisableSelfApproval.statusCode, 403);

  const adminEnableWeakDualChange = evaluateSettingsGovernancePolicy({
    actorRole: 'admin',
    current,
    updates: { requireDualApproval: true },
  });
  assert.equal(adminEnableWeakDualChange.allowed, false);
  assert.equal(adminEnableWeakDualChange.statusCode, 403);

  // Admin keeping governance flags unchanged (e.g. changing only activeModel) is permitted
  const adminUnchangedGovernance = evaluateSettingsGovernancePolicy({
    actorRole: 'admin',
    current,
    updates: { preventSelfApproval: true, requireDualApproval: false },
  });
  assert.equal(adminUnchangedGovernance.allowed, true);

  // Owner can modify governance policy
  const ownerUpdate = evaluateSettingsGovernancePolicy({
    actorRole: 'owner',
    current,
    updates: { preventSelfApproval: false, requireDualApproval: true },
  });
  assert.equal(ownerUpdate.allowed, true);

  // Non-settings roles blocked
  const analystUpdate = evaluateSettingsGovernancePolicy({
    actorRole: 'analyst',
    current,
    updates: { preventSelfApproval: true },
  });
  assert.equal(analystUpdate.allowed, false);
  assert.equal(analystUpdate.statusCode, 403);
});

test('Repair 5 Unit: verifyBearerToken enables checkRevoked=true and handles all error states consistently', async () => {
  let observedCheckRevoked: boolean | undefined;
  const okRes = await verifyBearerToken('Bearer good-tok', async (_token, checkRevoked) => {
    observedCheckRevoked = checkRevoked;
    return makeDecodedToken({
      uid: 'u1',
      email: 'u1@acme.com',
      emailVerified: true,
      name: 'U1',
      role: 'analyst',
    });
  });
  assert.equal(okRes.ok, true);
  assert.equal(observedCheckRevoked, true);

  const missing = await verifyBearerToken(undefined);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.statusCode, 401);

  const empty = await verifyBearerToken('Bearer    ');
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.statusCode, 401);

  const revoked = await verifyBearerToken('Bearer rev', async () => {
    throw Object.assign(new Error('Revoked'), { code: 'auth/id-token-revoked' });
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) {
    assert.equal(revoked.statusCode, 401);
    assert.match(revoked.error, /revoked/i);
  }

  const expired = await verifyBearerToken('Bearer exp', async () => {
    throw Object.assign(new Error('Expired'), { code: 'auth/id-token-expired' });
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) {
    assert.equal(expired.statusCode, 401);
    assert.match(expired.error, /expired/i);
  }

  const disabled = await verifyBearerToken('Bearer dis', async () => {
    throw Object.assign(new Error('Disabled'), { code: 'auth/user-disabled' });
  });
  assert.equal(disabled.ok, false);
  if (!disabled.ok) {
    assert.equal(disabled.statusCode, 401);
    assert.match(disabled.error, /disabled/i);
  }
});

// ---------------------------------------------------------------------------
// HTTP INTEGRATION TESTS — REAL EXPRESS ROUTES VIA createKairosApp
// ---------------------------------------------------------------------------

test('Repair 1 HTTP: enforces owner escalation bounds, role validation, and last-owner guard', async () => {
  const harness = createHarness();
  await withServer(harness.app, async (baseUrl) => {
    // Admin inviting someone as owner -> 403
    const inviteOwner = await jsonReq(baseUrl, 'POST', '/api/workspaces/members', 'tok-admin', {
      email: 'crony@acme.com',
      role: 'owner',
    });
    assert.equal(inviteOwner.status, 403);

    // Admin promoting themselves or analyst to owner -> 403
    const promoteToOwner = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/3', 'tok-admin', {
      role: 'owner',
    });
    assert.equal(promoteToOwner.status, 403);

    // Admin trying to demote existing owner -> 403
    const demoteOwner = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/1', 'tok-admin', {
      role: 'analyst',
    });
    assert.equal(demoteOwner.status, 403);

    // Invalid role -> 400
    const invalidRole = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/3', 'tok-owner', {
      role: 'root',
    });
    assert.equal(invalidRole.status, 400);

    // Owner cannot demote the last remaining owner -> 400
    const demoteLastOwner = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/1', 'tok-owner', {
      role: 'admin',
    });
    assert.equal(demoteLastOwner.status, 400);

    // Owner CAN promote admin to owner -> 200
    const ownerPromote = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/2', 'tok-owner', {
      role: 'owner',
    });
    assert.equal(ownerPromote.status, 200);

    // Now with 2 owners, owner CAN demote the second owner -> 200
    const ownerDemoteSecond = await jsonReq(baseUrl, 'PATCH', '/api/workspaces/members/2', 'tok-owner', {
      role: 'admin',
    });
    assert.equal(ownerDemoteSecond.status, 200);
  });
});

test('Repair 2 HTTP: workspace reconciliation forwards verified email status from Firebase token', async () => {
  const harness = createHarness();
  await withServer(harness.app, async (baseUrl) => {
    const resUnverified = await jsonReq(baseUrl, 'GET', '/api/workspace', 'tok-unverified');
    assert.equal(resUnverified.status, 200);
    assert.equal(harness.getOrCreateCalls.at(-1)?.emailVerified, false);

    const resVerified = await jsonReq(baseUrl, 'GET', '/api/workspace', 'tok-analyst');
    assert.equal(resVerified.status, 200);
    assert.equal(harness.getOrCreateCalls.at(-1)?.emailVerified, true);
  });
});

test('Repair 3 HTTP: closes missing route permissions while preserving legitimate read access', async () => {
  const harness = createHarness();
  await withServer(harness.app, async (baseUrl) => {
    // Observer (read-only) must be denied on mutations, audit ledger, workspace creation, and member list
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/contradictions/scan', 'tok-observer', { decisionId: 'dec-rec' })).status, 403);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/notifications/notif-1/read', 'tok-observer')).status, 403);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/notifications/read-all', 'tok-observer')).status, 403);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/workspaces', 'tok-observer', { name: 'Rogue WS' })).status, 403);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/audit', 'tok-observer')).status, 403);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/workspaces/members', 'tok-observer')).status, 403);

    // Observer keeps legitimate workspace read access
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/decisions', 'tok-observer')).status, 200);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/settings', 'tok-observer')).status, 200);

    // Analyst (has evidence:create, decision:edit, execution:edit; lacks audit:verify, workspace:manage)
    assert.equal(hasPermission('analyst', 'evidence:create'), true);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/contradictions/scan', 'tok-analyst', { decisionId: 'dec-rec' })).status, 200);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/notifications/notif-1/read', 'tok-analyst')).status, 200);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/notifications/read-all', 'tok-analyst')).status, 200);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/audit', 'tok-analyst')).status, 403);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/workspaces/members', 'tok-analyst')).status, 403);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/workspaces', 'tok-analyst', { name: 'Unauthorized WS' })).status, 403);

    // Reviewer (has audit:verify, evidence:verify; lacks workspace:manage)
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/audit', 'tok-reviewer')).status, 200);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/workspaces/members', 'tok-reviewer')).status, 403);

    // Admin (has workspace:manage) can list members & create workspace
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/workspaces/members', 'tok-admin')).status, 200);
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/workspaces', 'tok-admin', { name: 'Authorized WS' })).status, 201);
  });
});

test('Repair 4 HTTP: prevents admin self-approval bypass and enforces lifecycle transition on approvals', async () => {
  const harness = createHarness();
  await withServer(harness.app, async (baseUrl) => {
    // 1. Admin cannot disable preventSelfApproval or toggle requireDualApproval -> 403
    const weakenAttempt = await jsonReq(baseUrl, 'PUT', '/api/settings', 'tok-admin', {
      preventSelfApproval: false,
      activeModel: 'gemini-4-hydrogen',
    });
    assert.equal(weakenAttempt.status, 403);
    assert.equal(harness.getSettings().preventSelfApproval, true);

    // 2. Admin CAN save non-governance model configuration when governance flags remain unchanged -> 200
    const safeModelUpdate = await jsonReq(baseUrl, 'PUT', '/api/settings', 'tok-admin', {
      activeModel: 'gemini-4-neon',
      allowFallback: true,
      preventSelfApproval: true,
      requireDualApproval: false,
    });
    assert.equal(safeModelUpdate.status, 200);
    assert.equal(harness.getSettings().activeModel, 'gemini-4-neon');

    // 3. Cannot approve a 'draft' decision directly -> 400 lifecycle violation
    const approveDraft = await jsonReq(baseUrl, 'POST', '/api/approvals', 'tok-reviewer', {
      decisionId: 'dec-draft',
      vote: 'approve',
    });
    assert.equal(approveDraft.status, 400);

    // 4. Admin (creator of dec-rec) still blocked from self-approving dec-rec -> 403
    const selfApprove = await jsonReq(baseUrl, 'POST', '/api/approvals', 'tok-admin', {
      decisionId: 'dec-rec',
      vote: 'approve',
    });
    assert.equal(selfApprove.status, 403);

    // 5. Independent reviewer approving 'recommended' decision succeeds -> 201 and transitions to 'approved'
    const validApprove = await jsonReq(baseUrl, 'POST', '/api/approvals', 'tok-reviewer', {
      decisionId: 'dec-rec',
      vote: 'approve',
      executiveMemo: 'Board concurrence verified.',
    });
    assert.equal(validApprove.status, 201);
  });
});

test('Repair 5 HTTP: rejects revoked/expired tokens and revokes refresh tokens on logout', async () => {
  const harness = createHarness();
  await withServer(harness.app, async (baseUrl) => {
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/decisions')).status, 401);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/decisions', 'tok-expired')).status, 401);
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/decisions', 'tok-revoked')).status, 401);

    // Valid token works before logout
    assert.equal((await jsonReq(baseUrl, 'GET', '/api/decisions', 'tok-analyst')).status, 200);

    // Logout triggers revokeRefreshTokens(uid)
    const logoutRes = await jsonReq(baseUrl, 'POST', '/api/auth/logout', 'tok-analyst');
    assert.equal(logoutRes.status, 200);
    assert.deepEqual(harness.revokeCalls, ['uid-analyst']);

    // Subsequent requests with the analyst's token are now rejected with 401 (checkRevoked=true)
    const afterLogout = await jsonReq(baseUrl, 'GET', '/api/decisions', 'tok-analyst');
    assert.equal(afterLogout.status, 401);
  });
});
