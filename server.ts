/**
 * KAIROS v1.0 // Strategic Decision Intelligence Server
 * PostgreSQL + Drizzle ORM + Firebase Auth + RBAC + Tamper-Evident Audit + Gemini 4 Orchestrator
 */

import crypto from 'node:crypto';
import express, { type Express, type NextFunction, type Response } from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db, pool } from './src/db/index.ts';
import * as defaultRepo from './src/db/repository.ts';
import { buildDemoSandboxBundle } from './src/db/seed.ts';
import { AGENT_PROFILES, DECISION_TEMPLATES, INITIAL_SIM_PARAMS } from './src/data/seedData.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  createRequireAuth,
  evaluateRoleAssignmentPolicy,
  evaluateSettingsGovernancePolicy,
  getPermissionsForRole,
  hasAnyPermission,
  hasPermission,
  isValidWorkspaceRole,
  type AuthRequest,
  type VerifyIdTokenFn,
} from './src/middleware/auth.ts';
import {
  ApprovalVoteSchema,
  createRateLimiter,
  DecisionCreateSchema,
  DecisionUpdateSchema,
  DemoCouncilExecuteSchema,
  EvidenceCreateSchema,
  EvidenceDependenciesUpdateSchema,
  ExecutionCreateSchema,
  ExecutionUpdateSchema,
  GraphEntityCreateSchema,
  GraphRelationshipCreateSchema,
  MemberRoleUpdateSchema,
  parseBody,
  RealityCreateSchema,
  securityHeaders,
} from './src/middleware/security.ts';
import {
  extractClaimsWithAI,
  executeCouncilDeliberation,
  getGeminiClient,
  type GenerateContentFn,
} from './src/services/geminiOrchestrator.ts';
import { extractDocumentContent, MAX_UPLOAD_BYTES } from './src/utils/documentParser.ts';
import {
  detectCircularDependencies,
  propagateMultiVariableChanges,
  propagateVariableChange,
} from './src/utils/dependencyEngine.ts';
import {
  analyzeEvidenceDependencies,
  computeRealityObservationMetrics,
  computeWhatChangedAlerts,
  detectContradictions,
  extractInstitutionalLessons,
  summarizeCalibration,
} from './src/utils/epistemic.ts';
import {
  canTransitionDecisionStatus,
  detectMaterialPostApprovalChange,
  diffDecisionSnapshots,
  evaluateApprovalGovernance,
} from './src/utils/lifecycle.ts';
import { evaluateDecisionScorecard } from './src/utils/scorecard.ts';
import { runScenarioAnalysis, SIMULATION_MODEL_VERSION } from './src/utils/simulationEngine.ts';
import type { ApprovalRecord, Decision, DecisionStatus, PermissionAction, SimulationParameters } from './src/types/kairos.ts';

dotenv.config();

export interface KairosServerDeps {
  verifyIdToken?: VerifyIdTokenFn;
  revokeRefreshTokens?: (uid: string) => Promise<void>;
  repo?: typeof defaultRepo;
  checkDbHealth?: () => Promise<boolean>;
  generateContentFn?: GenerateContentFn;
}

export function createKairosApp(deps: KairosServerDeps = {}): Express {
  const repo = deps.repo ?? defaultRepo;
  const requireAuth = createRequireAuth(deps.verifyIdToken);
  const revokeRefreshTokens =
    deps.revokeRefreshTokens ?? ((uid: string) => adminAuth.revokeRefreshTokens(uid));
  const checkDbHealth =
    deps.checkDbHealth ??
    (async () => {
      await db.execute(sql`SELECT 1`);
      return true;
    });

  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(express.json({ limit: '15mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
  });

  const apiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 240,
    bucketName: 'api-general',
  });

  const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    bucketName: 'ai-ops',
  });

  const uploadRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    bucketName: 'uploads',
  });

  app.use('/api', apiRateLimiter, (req: AuthRequest, res: Response, next: NextFunction) => {
    res.setTimeout(180_000);
    const startedAt = Date.now();
    res.on('finish', () => {
      if (process.env.KAIROS_NO_LISTEN !== '1' && res.statusCode >= 500) {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'api_response_error',
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Date.now() - startedAt,
            workspaceId: req.workspaceId ?? null,
          })
        );
      }
    });
    next();
  });

  /**
   * Resolves authenticated user -> DB user -> active workspaceId (via header x-workspace-id or query) -> RBAC role.
   */
  async function resolveWorkspaceContext(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@kairos.local`;
      const emailVerified = req.user!.email_verified === true;
      const displayName = (req.user!.name as string | undefined) || email.split('@')[0];

      const { dbUser, workspaces } = await repo.getOrCreateUserAndWorkspaces(
        uid,
        email,
        displayName,
        emailVerified
      );
      const requestedWsRaw = req.headers['x-workspace-id'] || req.query.workspaceId;
      const requestedWsId = requestedWsRaw ? Number(requestedWsRaw) : null;

      const matched = requestedWsId
        ? workspaces.find((w) => w.id === requestedWsId)
        : workspaces[0];

      if (!matched) {
        res.status(403).json({ error: 'Forbidden: You do not have access to this workspace.' });
        return;
      }

      req.dbUserId = dbUser.id;
      req.workspaceId = matched.id;
      req.workspaceRole = matched.role;
      next();
    } catch (err) {
      console.error('Workspace context resolution error:', err);
      res.status(500).json({ error: 'Failed to resolve tenant workspace context.' });
    }
  }

  function requirePermission(permission: PermissionAction) {
    return (req: AuthRequest, res: Response, next: NextFunction): void => {
      const role = req.workspaceRole || 'observer';
      if (!hasPermission(role, permission)) {
        res.status(403).json({
          error: `Forbidden: Role "${role}" lacks required permission "${permission}".`,
        });
        return;
      }
      next();
    };
  }

  function requireAnyPermission(permissions: PermissionAction[]) {
    return (req: AuthRequest, res: Response, next: NextFunction): void => {
      const role = req.workspaceRole || 'observer';
      if (!hasAnyPermission(role, permissions)) {
        res.status(403).json({
          error: `Forbidden: Role "${role}" lacks required permissions (${permissions.join(' | ')}).`,
        });
        return;
      }
      next();
    };
  }

// -------------------------------------------------------------
// PUBLIC ROUTES (Health, Static Catalogs, Isolated Demo Sandbox)
// -------------------------------------------------------------

app.get('/api/health', async (_req, res: Response) => {
  let dbHealthy = false;
  try {
    dbHealthy = await checkDbHealth();
  } catch {
    dbHealthy = false;
  }

  res.status(dbHealthy ? 200 : 503).json({
    status: dbHealthy ? 'nominal' : 'degraded',
    service: 'KAIROS Decision OS v1.0',
    timestamp: new Date().toISOString(),
    dbHealthy,
    aiEngineActive: Boolean(getGeminiClient()),
  });
});

app.get('/api/templates', (_req, res: Response) => {
  res.json(DECISION_TEMPLATES);
});

app.get('/api/agents/profiles', (_req, res: Response) => {
  res.json(AGENT_PROFILES);
});

/**
 * Strictly isolated Demo Sandbox endpoint (never queries real tenant DB tables).
 */
app.get('/api/demo/overview', (_req, res: Response) => {
  const bundle = buildDemoSandboxBundle();
  const activeDec = bundle.decisions[0];
  const activeEvidence = bundle.evidence.filter((e) => e.associatedDecisionId === activeDec.id);
  const activeContradictions = bundle.contradictions.filter((c) => c.decisionId === activeDec.id);
  const activeSimRuns = bundle.simulationRuns.filter((r) => r.decisionId === activeDec.id);
  const activeTasks = bundle.tasks.filter((t) => t.decisionId === activeDec.id);
  const activeReality = bundle.realityMetrics.filter((m) => m.decisionId === activeDec.id);

  const scorecard = evaluateDecisionScorecard({
    decision: activeDec,
    evidence: activeEvidence,
    contradictions: activeContradictions,
    councilRun: bundle.councilRun,
    simulationRuns: activeSimRuns,
    tasks: activeTasks,
    realityMetrics: activeReality,
  });
  const whatChanged = computeWhatChangedAlerts({
    decisionId: activeDec.id,
    evidence: bundle.evidence,
    contradictions: bundle.contradictions,
    realityMetrics: bundle.realityMetrics,
    simulationRuns: bundle.simulationRuns,
    dependencyAlerts: [],
  });
  const calibration = summarizeCalibration(bundle.realityMetrics);
  const institutionalLessons = extractInstitutionalLessons(bundle.decisions, bundle.realityMetrics, activeDec);

  res.json({
    isDemoMode: true,
    ...bundle,
    scorecard,
    whatChanged,
    calibration,
    institutionalLessons,
    templates: DECISION_TEMPLATES,
    agentProfiles: AGENT_PROFILES,
  });
});

/**
 * Stateless Demo Sandbox Council Execution (zero DB writes; enables visitors to formulate
 * and deliberate custom global/multi-domain decisions prior to Google Sign-In).
 */
app.post('/api/demo/council', aiRateLimiter, async (req, res: Response) => {
  try {
    const parsed = parseBody(DemoCouncilExecuteSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const rawDec = parsed.data.decision;
    const nowIso = new Date().toISOString();
    const sandboxDecision: Decision = {
      id: rawDec.id,
      code: rawDec.code,
      title: rawDec.title,
      problemStatement: rawDec.problemStatement || '',
      organization: rawDec.organization || 'Executive Organization',
      industry: rawDec.industry || 'Enterprise Strategy',
      geographicScope: rawDec.geographicScope || 'Global',
      decisionOwner: rawDec.decisionOwner || 'Decision Architect',
      strategicObjective: rawDec.strategicObjective || '',
      capitalAllocation: Number(rawDec.capitalAllocation ?? 1000000),
      budget: Number(rawDec.budget ?? rawDec.capitalAllocation ?? 1000000),
      timeHorizonMonths: Number(rawDec.timeHorizonMonths ?? 24),
      riskTolerance: rawDec.riskTolerance,
      constraints: rawDec.constraints || [],
      objectives: rawDec.objectives || [],
      successCriteria: rawDec.successCriteria || [],
      tags: rawDec.tags || ['Strategy'],
      status: (rawDec.status as DecisionStatus) || 'draft',
      version: Number(rawDec.version ?? 1),
      isDemo: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const { run, warning } = await executeCouncilDeliberation({
      decision: sandboxDecision,
      evidence: parsed.data.evidence || [],
      contradictions: parsed.data.contradictions || [],
      latestSimulation: parsed.data.latestSimulation || null,
      modelName: parsed.data.modelName || 'gemini-4-hydrogen',
      allowFallback: true,
      executedByEmail: 'demo@kairos-sandbox.local',
      generateContentFn: deps.generateContentFn,
    });

    res.json({ ...run, warning });
  } catch (err: unknown) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Demo council execution failed.' });
  }
});

// -------------------------------------------------------------
// AUTHENTICATED WORKSPACE & RBAC ROUTES
// -------------------------------------------------------------

app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await revokeRefreshTokens(req.user!.uid);
    res.json({ success: true, revoked: true });
  } catch (err) {
    console.error('Token revocation failed during logout:', err);
    res.status(500).json({ error: 'Failed to revoke session tokens.' });
  }
});

app.get('/api/workspace', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@kairos.local`;
    const emailVerified = req.user!.email_verified === true;
    const displayName = (req.user!.name as string | undefined) || email.split('@')[0];

    const { dbUser, workspaces } = await repo.getOrCreateUserAndWorkspaces(
      uid,
      email,
      displayName,
      emailVerified
    );
    const requestedId = req.headers['x-workspace-id'] ? Number(req.headers['x-workspace-id']) : null;
    const active = (requestedId && workspaces.find((w) => w.id === requestedId)) || workspaces[0];
    const settings = await repo.getSystemSettings(active.id);

    res.json({
      currentWorkspace: active.name,
      currentWorkspaceId: active.id,
      isDemoMode: false,
      isAuthenticated: true,
      workspaces: workspaces.map((w) => w.name),
      workspaceList: workspaces,
      currentUser: {
        uid: dbUser.uid,
        name: dbUser.displayName,
        email: dbUser.email,
        role: `${active.role.toUpperCase()} (${active.organizationName})`,
        workspaceRole: active.role,
        accessTier: `RBAC:${active.role.toUpperCase()}`,
      },
      permissions: getPermissionsForRole(active.role),
      settings,
      systemStatus: 'nominal',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Workspace lookup error';
    res.status(500).json({ error: msg });
  }
});

app.post(
  '/api/workspaces',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('workspace:manage'),
  async (req: AuthRequest, res: Response) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (name.length < 3) {
        res.status(400).json({ error: 'Workspace name must be at least 3 characters.' });
        return;
      }
      const created = await repo.createWorkspaceForUser({
        userId: req.dbUserId!,
        uid: req.user!.uid,
        email: req.user!.email || '',
        name,
        description: String(req.body?.description || ''),
      });
      res.status(201).json(created);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create workspace' });
    }
  }
);

app.get(
  '/api/workspaces/members',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('workspace:manage'),
  async (req: AuthRequest, res: Response) => {
    const members = await repo.getWorkspaceMembers(req.workspaceId!);
    res.json(members);
  }
);

app.post(
  '/api/workspaces/members',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('workspace:manage'),
  async (req: AuthRequest, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const role = req.body?.role ?? 'analyst';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (!isValidWorkspaceRole(role)) {
        res.status(400).json({ error: 'Invalid RBAC role.' });
        return;
      }
      const fastPolicy = evaluateRoleAssignmentPolicy({
        actorRole: req.workspaceRole!,
        targetCurrentRole: null,
        newRole: role,
        currentOwnerCount: 1,
      });
      if (!fastPolicy.allowed) {
        res.status(fastPolicy.statusCode || 403).json({ error: fastPolicy.error });
        return;
      }

      const member = await repo.inviteMemberByEmail({
        workspaceId: req.workspaceId!,
        email,
        role,
        actorRole: req.workspaceRole!,
      });
      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: 'MEMBER_INVITED',
        entityType: 'membership',
        entityId: String(member.id),
        metadata: { invitedEmail: email, role },
      });
      res.status(201).json(member);
    } catch (err: unknown) {
      if (err instanceof defaultRepo.PolicyError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to invite member' });
    }
  }
);

app.patch(
  '/api/workspaces/members/:membershipId',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('workspace:manage'),
  async (req: AuthRequest, res: Response) => {
    try {
      const membershipId = Number(req.params.membershipId);
      if (!Number.isInteger(membershipId) || membershipId <= 0) {
        res.status(400).json({ error: 'Invalid membershipId.' });
        return;
      }
      const parsedRole = parseBody(MemberRoleUpdateSchema, req.body);
      if (!parsedRole.ok) {
        res.status(400).json({ error: parsedRole.error });
        return;
      }
      const role = parsedRole.data.role;
      const fastPolicy = evaluateRoleAssignmentPolicy({
        actorRole: req.workspaceRole!,
        targetCurrentRole: null,
        newRole: role,
        currentOwnerCount: 1,
      });
      if (!fastPolicy.allowed) {
        res.status(fastPolicy.statusCode || 403).json({ error: fastPolicy.error });
        return;
      }

      const updated = await repo.updateMemberRole(
        req.workspaceId!,
        membershipId,
        role,
        req.workspaceRole!
      );
      if (!updated) {
        res.status(404).json({ error: 'Membership record not found.' });
        return;
      }
      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: 'MEMBER_ROLE_UPDATED',
        entityType: 'membership',
        entityId: String(membershipId),
        metadata: { newRole: role },
      });
      res.json(updated);
    } catch (err: unknown) {
      if (err instanceof defaultRepo.PolicyError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update member role' });
    }
  }
);

// -------------------------------------------------------------
// DECISIONS, LIFECYCLE, VERSIONS, SCORECARD & COMPARISON
// -------------------------------------------------------------

app.get('/api/decisions', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const list = await repo.getDecisions(req.workspaceId!);
  res.json(list);
});

app.get('/api/decisions/:id', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const dec = await repo.getDecisionById(req.workspaceId!, req.params.id);
  if (!dec) {
    res.status(404).json({ error: 'Decision not found' });
    return;
  }
  res.json(dec);
});

app.post(
  '/api/decisions',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('decision:create'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(DecisionCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const created = await repo.createDecision({
      workspaceId: req.workspaceId!,
      uid: req.user!.uid,
      email: req.user!.email || '',
      data: parsed.data,
    });
    await repo.createNotification({
      workspaceId: req.workspaceId!,
      type: 'info',
      title: `NEW DECISION REGISTERED (${created.code})`,
      description: created.title,
      relatedEntityType: 'decision',
      relatedEntityId: created.id,
    });
    res.status(201).json(created);
  }
);

app.put(
  '/api/decisions/:id',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('decision:edit'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(DecisionUpdateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const existing = await repo.getDecisionById(req.workspaceId!, req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Decision not found' });
      return;
    }

    const { confirmMaterialEdit, changeSummary, ...cleanUpdates } = parsed.data;
    const requestedStatus = cleanUpdates.status as DecisionStatus | undefined;

    if (requestedStatus && requestedStatus !== existing.status) {
      if (!hasPermission(req.workspaceRole!, 'decision:transition')) {
        res.status(403).json({ error: 'Role lacks permission to transition decision lifecycle state.' });
        return;
      }
      const check = canTransitionDecisionStatus(existing.status, requestedStatus);
      if (!check.allowed) {
        res.status(400).json({ error: check.reason });
        return;
      }
    }

    const materialCheck = detectMaterialPostApprovalChange(existing, cleanUpdates);
    if (materialCheck.hasMaterialChanges && !confirmMaterialEdit) {
      res.status(409).json({
        error:
          'Material changes to an approved or in-execution decision will supersede existing approvals and require confirmation.',
        requiresConfirmation: true,
        materialFields: materialCheck.materialFields,
        impactedAreas: materialCheck.impactedAreas,
      });
      return;
    }

    // If approved decision underwent confirmed material edit without explicit status, return to recommended for re-ratification
    const effectiveUpdates: Partial<typeof existing> = { ...cleanUpdates };
    if (
      materialCheck.hasMaterialChanges &&
      existing.status === 'approved' &&
      (!requestedStatus || requestedStatus === 'approved')
    ) {
      effectiveUpdates.status = 'recommended';
    }

    const updated = await repo.updateDecision({
      workspaceId: req.workspaceId!,
      decisionId: req.params.id,
      uid: req.user!.uid,
      email: req.user!.email || '',
      updates: effectiveUpdates,
      changeSummary:
        changeSummary ||
        (materialCheck.hasMaterialChanges
          ? `Material post-approval revision (${materialCheck.materialFields.join(', ')})`
          : undefined),
      supersedeApprovals: materialCheck.hasMaterialChanges,
      auditAction: materialCheck.hasMaterialChanges ? 'DECISION_MATERIAL_CHANGE_POST_APPROVAL' : undefined,
    });

    if (materialCheck.hasMaterialChanges && updated) {
      await repo.createNotification({
        workspaceId: req.workspaceId!,
        type: 'warning',
        title: `MATERIAL POST-APPROVAL CHANGE (${updated.code} v${updated.version})`,
        description: `Modified ${materialCheck.materialFields.join(', ')}. Prior approvals marked superseded; board re-ratification recommended.`,
        relatedEntityType: 'decision',
        relatedEntityId: updated.id,
      });
    }

    res.json({
      ...updated,
      supersededPriorApprovals: materialCheck.hasMaterialChanges,
      impactedAreas: materialCheck.impactedAreas,
    });
  }
);

app.delete(
  '/api/decisions/:id',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('decision:delete'),
  async (req: AuthRequest, res: Response) => {
    const deleted = await repo.deleteDecision(req.workspaceId!, req.params.id, req.user!.uid, req.user!.email || '');
    if (!deleted) {
      res.status(404).json({ error: 'Decision not found' });
      return;
    }
    res.json({ success: true });
  }
);

app.get('/api/decisions/:id/versions', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const [versions, evidence, simRuns, latestCouncil] = await Promise.all([
    repo.getDecisionVersions(req.workspaceId!, req.params.id),
    repo.getEvidence(req.workspaceId!, req.params.id),
    repo.getSimulationRuns(req.workspaceId!, req.params.id),
    repo.getLatestCouncilRun(req.workspaceId!, req.params.id),
  ]);

  const enriched = versions.map((v, idx) => {
    const prev = versions[idx + 1];
    const changedFields = prev ? diffDecisionSnapshots(prev.snapshot, v.snapshot) : ['initial'];
    const versionTime = Date.parse(v.createdAt);
    const impactedArtifacts: { type: string; id: string; title: string; reason: string }[] = [];

    if (prev) {
      const quantitativeShift = changedFields.some((f) =>
        ['capitalAllocation', 'budget', 'timeHorizonMonths', 'riskTolerance'].includes(f)
      );
      if (quantitativeShift) {
        for (const sim of simRuns.slice(0, 3)) {
          if (Date.parse(sim.createdAt) < versionTime) {
            impactedArtifacts.push({
              type: 'simulation',
              id: sim.id,
              title: `${sim.scenarioName} (seed ${sim.seed})`,
              reason: 'Financial baseline modified after simulation run',
            });
          }
        }
      }
      if (latestCouncil && latestCouncil.status === 'completed' && Date.parse(latestCouncil.timestamp) < versionTime) {
        impactedArtifacts.push({
          type: 'council',
          id: latestCouncil.id,
          title: `7-Agent Council (${latestCouncil.verdict || 'Synthesized'})`,
          reason: 'Decision specification revised after council synthesis',
        });
      }
      if (changedFields.includes('problemStatement') || changedFields.includes('strategicObjective')) {
        for (const ev of evidence.slice(0, 3)) {
          impactedArtifacts.push({
            type: 'evidence',
            id: ev.id,
            title: ev.title,
            reason: 'Verify evidentiary relevance against updated mandate',
          });
        }
      }
    }

    return {
      ...v,
      changedFields,
      impactedArtifacts,
      reSimulationRecommended: impactedArtifacts.some((a) => a.type === 'simulation'),
    };
  });
  res.json(enriched);
});

app.get('/api/decisions/:id/scorecard', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const dec = await repo.getDecisionById(req.workspaceId!, req.params.id);
  if (!dec) {
    res.status(404).json({ error: 'Decision not found' });
    return;
  }
  const [evidence, contradictions, councilRun, simulationRuns, depState, tasks, reality] = await Promise.all([
    repo.getEvidence(req.workspaceId!, dec.id),
    repo.getContradictions(req.workspaceId!, dec.id),
    repo.getLatestCouncilRun(req.workspaceId!, dec.id),
    repo.getSimulationRuns(req.workspaceId!, dec.id),
    repo.getDependencyState(req.workspaceId!),
    repo.getExecutionTasks(req.workspaceId!, dec.id),
    repo.getRealityMetrics(req.workspaceId!, dec.id),
  ]);

  const scorecard = evaluateDecisionScorecard({
    decision: dec,
    evidence,
    contradictions,
    councilRun,
    simulationRuns,
    dependencyAlerts: depState.impactLog,
    tasks,
    realityMetrics: reality,
  });
  res.json(scorecard);
});

app.get('/api/decisions/:id/what-changed', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const [evidence, contradictions, realityMetrics, simulationRuns, depState, settings] = await Promise.all([
    repo.getEvidence(req.workspaceId!, req.params.id),
    repo.getContradictions(req.workspaceId!, req.params.id),
    repo.getRealityMetrics(req.workspaceId!, req.params.id),
    repo.getSimulationRuns(req.workspaceId!, req.params.id),
    repo.getDependencyState(req.workspaceId!),
    repo.getSystemSettings(req.workspaceId!),
  ]);

  const alerts = computeWhatChangedAlerts({
    decisionId: req.params.id,
    evidence,
    contradictions,
    realityMetrics,
    simulationRuns,
    dependencyAlerts: depState.impactLog,
    freshnessThresholdDays: settings.freshnessThresholdDays,
    categoryFreshnessPolicies: settings.categoryFreshnessPolicies,
  });
  res.json(alerts);
});

app.post('/api/decisions/compare', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const { decisionIds } = req.body as { decisionIds?: string[] };
  if (!Array.isArray(decisionIds) || decisionIds.length < 2) {
    res.status(400).json({ error: 'Select at least 2 decision IDs to compare.' });
    return;
  }

  const comparisons = await Promise.all(
    decisionIds.slice(0, 4).map(async (id) => {
      const dec = await repo.getDecisionById(req.workspaceId!, id);
      if (!dec) return null;
      const [evidence, contradictions, councilRun, simRuns, tasks, reality] = await Promise.all([
        repo.getEvidence(req.workspaceId!, id),
        repo.getContradictions(req.workspaceId!, id),
        repo.getLatestCouncilRun(req.workspaceId!, id),
        repo.getSimulationRuns(req.workspaceId!, id),
        repo.getExecutionTasks(req.workspaceId!, id),
        repo.getRealityMetrics(req.workspaceId!, id),
      ]);
      const scorecard = evaluateDecisionScorecard({
        decision: dec,
        evidence,
        contradictions,
        councilRun,
        simulationRuns: simRuns,
        tasks,
        realityMetrics: reality,
      });
      const latestSim = simRuns[0] || null;
      const openContradictions = contradictions.filter((c) => c.resolutionStatus === 'unresolved').length;
      const hardConstraintsCount = dec.constraints.filter((c) => c.isHardConstraint).length;
      const openBlockersCount = tasks.filter((t) => t.stage === 'blocked' || t.blockers.length > 0).length;
      const distinguishingAssumptions = evidence
        .filter((e) => e.epistemicType === 'ASSUMPTION' || e.verificationStatus === 'unverified')
        .slice(0, 3)
        .map((e) => e.title);

      return {
        decision: dec,
        scorecard,
        latestSimulation: latestSim,
        expectedNPV: latestSim?.output.expectedNPV ?? null,
        p10NPV: latestSim?.output.p10NPV ?? null,
        p50NPV: latestSim?.output.p50NPV ?? null,
        p90NPV: latestSim?.output.p90NPV ?? null,
        probabilityOfProfitability: latestSim?.output.probabilityOfProfitability ?? null,
        expectedIRR: latestSim?.output.expectedIRR ?? null,
        breakEvenMonth: latestSim?.output.breakEvenMonth ?? null,
        councilVerdict: councilRun?.verdict || 'Pending',
        consensusScore: councilRun?.consensusScore || 0,
        evidenceCount: evidence.length,
        openContradictions,
        hardConstraintsCount,
        openBlockersCount,
        distinguishingAssumptions,
        tradeOffAssessment: `Balances ${scorecard.readinessBand} (${scorecard.overallScore}/100), ${dec.riskTolerance} risk tolerance, and ${openContradictions} open contradiction(s).`,
      };
    })
  );

  res.json(comparisons.filter(Boolean));
});

// -------------------------------------------------------------
// EVIDENCE, DOCUMENT UPLOAD, EXTRACTION & CONTRADICTIONS
// -------------------------------------------------------------

app.get('/api/evidence', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const decisionId = req.query.decisionId as string | undefined;
  const items = await repo.getEvidence(req.workspaceId!, decisionId);
  res.json(items);
});

app.get('/api/evidence/documents', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const docs = await repo.getEvidenceDocuments(req.workspaceId!);
  res.json(docs);
});

app.get('/api/evidence/documents/:id', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const doc = await repo.getEvidenceDocumentById(req.workspaceId!, req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Evidence document not found in active workspace.' });
    return;
  }
  res.json(doc);
});

app.delete(
  '/api/evidence/documents/:id',
  requireAuth,
  resolveWorkspaceContext,
  requireAnyPermission(['evidence:upload', 'decision:delete']),
  async (req: AuthRequest, res: Response) => {
    const deleted = await repo.deleteEvidenceDocument({
      workspaceId: req.workspaceId!,
      documentId: req.params.id,
      uid: req.user!.uid,
      email: req.user!.email || '',
    });
    if (!deleted) {
      res.status(404).json({ error: 'Evidence document not found in active workspace.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  }
);

app.get('/api/evidence/dependencies', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const decisionId = req.query.decisionId as string | undefined;
  const items = await repo.getEvidence(req.workspaceId!, decisionId);
  res.json(analyzeEvidenceDependencies(items));
});

app.post(
  '/api/evidence',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:create'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(EvidenceCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const created = await repo.createEvidence({
      workspaceId: req.workspaceId!,
      uid: req.user!.uid,
      email: req.user!.email || '',
      item: { ...parsed.data, extractionSourceMode: 'manual' },
    });

    // Automatically scan for contradictions in this decision
    const allForDec = await repo.getEvidence(req.workspaceId!, created.associatedDecisionId);
    const detected = detectContradictions(allForDec, created.associatedDecisionId);
    const newContradictions = await repo.upsertDetectedContradictions(req.workspaceId!, detected);
    if (newContradictions.length > 0) {
      await repo.createNotification({
        workspaceId: req.workspaceId!,
        type: 'warning',
        title: `CONTRADICTION DETECTED (${newContradictions.length})`,
        description: newContradictions[0].description,
        relatedEntityType: 'evidence_contradiction',
        relatedEntityId: newContradictions[0].id,
      });
    }

    res.status(201).json({ item: created, newContradictions });
  }
);

app.patch(
  '/api/evidence/:id/verify',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:verify'),
  async (req: AuthRequest, res: Response) => {
    const status = req.body?.verificationStatus;
    if (!['verified', 'unverified', 'disputed', 'provisional'].includes(status)) {
      res.status(400).json({ error: 'Invalid verificationStatus value.' });
      return;
    }
    const updated = await repo.updateEvidenceVerification({
      workspaceId: req.workspaceId!,
      evidenceId: req.params.id,
      verificationStatus: status,
      uid: req.user!.uid,
      email: req.user!.email || '',
    });
    if (!updated) {
      res.status(404).json({ error: 'Evidence item not found.' });
      return;
    }
    res.json(updated);
  }
);

app.patch(
  '/api/evidence/:id/dependencies',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:create'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(EvidenceDependenciesUpdateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const updated = await repo.updateEvidenceDependencies({
      workspaceId: req.workspaceId!,
      evidenceId: req.params.id,
      dependsOnEvidenceIds: parsed.data.dependsOnEvidenceIds,
      uid: req.user!.uid,
      email: req.user!.email || '',
    });
    if (!updated) {
      res.status(404).json({ error: 'Evidence item not found.' });
      return;
    }
    const scopedItems = await repo.getEvidence(req.workspaceId!, updated.associatedDecisionId);
    res.json({
      item: updated,
      dependencies: analyzeEvidenceDependencies(scopedItems),
    });
  }
);

app.post(
  '/api/evidence/upload',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:upload'),
  uploadRateLimiter,
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file attached. Use multipart form field "file".' });
      return;
    }
    const decisionId = String(req.body?.decisionId || '').trim();

    try {
      const parsedDoc = await extractDocumentContent(file.buffer, file.originalname, file.mimetype);
      let savedDoc = await repo.saveEvidenceDocument({
        workspaceId: req.workspaceId!,
        decisionId: decisionId || null,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        fileHash: parsedDoc.fileHash,
        extractedText: parsedDoc.text,
        pageCount: parsedDoc.pageCount,
        extractedClaimsCount: 0,
        extractionStatus: 'completed',
        errorMessage: parsedDoc.warning || null,
        uploadedByUid: req.user!.uid,
      });

      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: parsedDoc.isScannedOrEmpty ? 'DOCUMENT_INGESTION_EMPTY' : 'DOCUMENT_INGESTED',
        entityType: 'evidence_document',
        entityId: savedDoc.id,
        metadata: {
          fileName: savedDoc.fileName,
          fileSize: savedDoc.fileSize,
          pageCount: parsedDoc.pageCount,
          duplicateDetected: savedDoc.duplicateDetected,
          isScannedOrEmpty: parsedDoc.isScannedOrEmpty,
        },
      });

      let extractedClaims: unknown[] = [];
      let extractionWarning: string | undefined = parsedDoc.warning;
      let sourceMode: string | undefined;
      let modelUsed: string | undefined;
      let promptVersion: string | undefined;
      let tokenUsage = 0;
      let estimatedCostUsd = 0;

      if (!parsedDoc.isScannedOrEmpty && decisionId && parsedDoc.text.length > 15 && req.body?.autoExtract !== 'false') {
        const settings = await repo.getSystemSettings(req.workspaceId!);
        const aiResult = await extractClaimsWithAI({
          rawText: parsedDoc.text,
          documentName: file.originalname,
          documentId: savedDoc.id,
          decisionId,
          modelName: settings.activeModel,
          allowFallback: settings.allowFallback,
          generateContentFn: deps.generateContentFn,
        });
        sourceMode = aiResult.sourceMode;
        modelUsed = aiResult.modelUsed;
        promptVersion = aiResult.promptVersion;
        tokenUsage = aiResult.tokenUsage;
        estimatedCostUsd = aiResult.estimatedCostUsd;
        extractionWarning = aiResult.warning || extractionWarning;

        const savedItems = [];
        for (const item of aiResult.items) {
          savedItems.push(
            await repo.createEvidence({
              workspaceId: req.workspaceId!,
              uid: req.user!.uid,
              email: req.user!.email || '',
              item,
            })
          );
        }
        extractedClaims = savedItems;

        await repo.updateEvidenceDocumentClaimsCount(req.workspaceId!, savedDoc.id, savedItems.length);
        savedDoc = { ...savedDoc, extractedClaimsCount: savedItems.length };

        const allForDec = await repo.getEvidence(req.workspaceId!, decisionId);
        const detected = detectContradictions(allForDec, decisionId);
        await repo.upsertDetectedContradictions(req.workspaceId!, detected);
      }

      res.status(201).json({
        document: savedDoc,
        extracted: extractedClaims,
        sourceMode,
        modelUsed,
        promptVersion,
        tokenUsage,
        estimatedCostUsd,
        warning: extractionWarning,
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Document ingestion failed.';
      const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const failedDoc = await repo
        .saveEvidenceDocument({
          workspaceId: req.workspaceId!,
          decisionId: decisionId || null,
          fileName: file.originalname,
          mimeType: file.mimetype || 'application/octet-stream',
          fileSize: file.size,
          fileHash,
          extractedText: '',
          extractionStatus: 'failed',
          errorMessage: errMsg,
          uploadedByUid: req.user!.uid,
        })
        .catch(() => null);

      res.status(400).json({ error: errMsg, document: failedDoc });
    }
  }
);

app.post(
  '/api/evidence/extract',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:create'),
  aiRateLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const { rawText, documentName, decisionId } = req.body;
      if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 10) {
        res.status(400).json({ error: 'Raw text (minimum 10 characters) is required.' });
        return;
      }

      const decisionsList = await repo.getDecisions(req.workspaceId!);
      const targetDecisionId = decisionId || decisionsList[0]?.id;
      if (!targetDecisionId) {
        res.status(400).json({ error: 'Create a decision before extracting evidence claims.' });
        return;
      }

      const settings = await repo.getSystemSettings(req.workspaceId!);
      const result = await extractClaimsWithAI({
        rawText,
        documentName: documentName || 'Direct Excerpt',
        decisionId: targetDecisionId,
        modelName: settings.activeModel,
        allowFallback: settings.allowFallback,
        generateContentFn: deps.generateContentFn,
      });

      const saved = [];
      for (const item of result.items) {
        saved.push(
          await repo.createEvidence({
            workspaceId: req.workspaceId!,
            uid: req.user!.uid,
            email: req.user!.email || '',
            item,
          })
        );
      }

      const allForDec = await repo.getEvidence(req.workspaceId!, targetDecisionId);
      const detected = detectContradictions(allForDec, targetDecisionId);
      const newContradictions = await repo.upsertDetectedContradictions(req.workspaceId!, detected);

      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: 'EVIDENCE_EXTRACTED_AI',
        entityType: 'decision',
        entityId: targetDecisionId,
        metadata: {
          extractedCount: saved.length,
          sourceMode: result.sourceMode,
          modelUsed: result.modelUsed,
          promptVersion: result.promptVersion,
          tokenUsage: result.tokenUsage,
          estimatedCostUsd: result.estimatedCostUsd,
        },
      });

      res.json({
        extracted: saved,
        newContradictions,
        sourceMode: result.sourceMode,
        modelUsed: result.modelUsed,
        promptVersion: result.promptVersion,
        promptTokens: result.promptTokens,
        outputTokens: result.outputTokens,
        tokenUsage: result.tokenUsage,
        estimatedCostUsd: result.estimatedCostUsd,
        warning: result.warning,
      });
    } catch (err: unknown) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Extraction failed.' });
    }
  }
);

app.get('/api/contradictions', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const decisionId = req.query.decisionId as string | undefined;
  const list = await repo.getContradictions(req.workspaceId!, decisionId);
  res.json(list);
});

app.post(
  '/api/contradictions/scan',
  requireAuth,
  resolveWorkspaceContext,
  requireAnyPermission(['evidence:create', 'evidence:verify']),
  async (req: AuthRequest, res: Response) => {
    const decisionId = String(req.body?.decisionId || '');
    if (!decisionId) {
      res.status(400).json({ error: 'decisionId is required.' });
      return;
    }
    const items = await repo.getEvidence(req.workspaceId!, decisionId);
    const detected = detectContradictions(items, decisionId);
    const created = await repo.upsertDetectedContradictions(req.workspaceId!, detected);
    const all = await repo.getContradictions(req.workspaceId!, decisionId);
    res.json({ newlyDetected: created.length, contradictions: all });
  }
);

app.patch(
  '/api/contradictions/:id/resolve',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:verify'),
  async (req: AuthRequest, res: Response) => {
    const { resolutionStatus, resolutionNote } = req.body;
    if (!['unresolved', 'qualified', 'resolved'].includes(resolutionStatus)) {
      res.status(400).json({ error: 'Invalid resolutionStatus.' });
      return;
    }
    const updated = await repo.resolveContradiction({
      workspaceId: req.workspaceId!,
      contradictionId: req.params.id,
      resolutionStatus,
      resolutionNote: String(resolutionNote || ''),
      uid: req.user!.uid,
      email: req.user!.email || '',
    });
    if (!updated) {
      res.status(404).json({ error: 'Contradiction not found.' });
      return;
    }
    res.json(updated);
  }
);

// -------------------------------------------------------------
// INTELLIGENCE NETWORK GRAPH
// -------------------------------------------------------------

app.get('/api/graph', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const graph = await repo.getGraph(req.workspaceId!);
  res.json(graph);
});

app.post(
  '/api/graph/entities',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:create'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(GraphEntityCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const created = await repo.createGraphEntity(req.workspaceId!, parsed.data);
    res.status(201).json(created);
  }
);

app.post(
  '/api/graph/relationships',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('evidence:create'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(GraphRelationshipCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const graph = await repo.getGraph(req.workspaceId!);
    const ids = new Set(graph.entities.map((e) => e.id));
    if (!ids.has(parsed.data.source) || !ids.has(parsed.data.target)) {
      res.status(400).json({ error: 'Source and target entities must belong to the active workspace.' });
      return;
    }
    const created = await repo.createGraphRelationship(req.workspaceId!, parsed.data);
    res.status(201).json(created);
  }
);

// -------------------------------------------------------------
// AGENT COUNCIL ORCHESTRATION
// -------------------------------------------------------------

app.get('/api/council/runs/:decisionId', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const run = await repo.getLatestCouncilRun(req.workspaceId!, req.params.decisionId);
  if (!run) {
    res.json({
      id: `council-idle-${req.params.decisionId}`,
      decisionId: req.params.decisionId,
      timestamp: new Date().toISOString(),
      status: 'idle',
      consensusScore: 0,
      unresolvedUncertainties: [],
      disagreements: [],
      alternatives: [],
      synthesizedRecommendation: 'No council deliberation executed yet for this decision.',
      findings: [],
      tokenUsage: 0,
      modelUsed: 'idle',
      sourceMode: 'deterministic_fallback',
    });
    return;
  }
  res.json(run);
});

app.post(
  '/api/council/execute',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('council:execute'),
  aiRateLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const { decisionId } = req.body;
      const dec = await repo.getDecisionById(req.workspaceId!, decisionId);
      if (!dec) {
        res.status(404).json({ error: 'Decision not found in active workspace.' });
        return;
      }

      const [evidence, contradictions, simRuns, settings] = await Promise.all([
        repo.getEvidence(req.workspaceId!, dec.id),
        repo.getContradictions(req.workspaceId!, dec.id),
        repo.getSimulationRuns(req.workspaceId!, dec.id),
        repo.getSystemSettings(req.workspaceId!),
      ]);

      const { run, warning } = await executeCouncilDeliberation({
        decision: dec,
        evidence,
        contradictions,
        latestSimulation: simRuns[0] || null,
        modelName: settings.activeModel,
        allowFallback: settings.allowFallback,
        executedByEmail: req.user!.email || '',
        generateContentFn: deps.generateContentFn,
      });

      const savedRun = await repo.saveCouncilRun(req.workspaceId!, run);

      if (dec.status === 'draft' || dec.status === 'investigating' || dec.status === 'simulating') {
        await repo.updateDecision({
          workspaceId: req.workspaceId!,
          decisionId: dec.id,
          uid: req.user!.uid,
          email: req.user!.email || '',
          updates: { status: 'recommended' },
          changeSummary: `Agent Council issued advisory verdict: ${savedRun.verdict} (${savedRun.consensusScore}% consensus)`,
        });
      }

      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: 'COUNCIL_EXECUTED',
        entityType: 'council_run',
        entityId: savedRun.id,
        metadata: {
          decisionId: dec.id,
          verdict: savedRun.verdict,
          consensusScore: savedRun.consensusScore,
          sourceMode: savedRun.sourceMode,
          modelUsed: savedRun.modelUsed,
          promptVersion: savedRun.promptVersion,
          tokenUsage: savedRun.tokenUsage,
          promptTokens: savedRun.promptTokens,
          outputTokens: savedRun.outputTokens,
          estimatedCostUsd: savedRun.estimatedCostUsd,
          stageCount: savedRun.orchestrationStages?.length ?? 7,
        },
      });

      await repo.createNotification({
        workspaceId: req.workspaceId!,
        type: savedRun.consensusScore >= 75 && savedRun.sourceMode === 'gemini' ? 'success' : 'warning',
        title: `COUNCIL VERDICT: ${(savedRun.verdict || '').toUpperCase()} (${savedRun.consensusScore}%)`,
        description: `${dec.code} synthesized via ${
          savedRun.sourceMode === 'gemini'
            ? savedRun.modelUsed
            : savedRun.sourceMode === 'partial_fallback'
            ? `${savedRun.modelUsed} (partial fallback)`
            : 'deterministic engine'
        }.`,
        relatedEntityType: 'decision',
        relatedEntityId: dec.id,
      });

      res.json({ ...savedRun, warning });
    } catch (err: unknown) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Council execution failed.' });
    }
  }
);

// -------------------------------------------------------------
// QUANTITATIVE MONTE CARLO SIMULATION CHAMBER
// -------------------------------------------------------------

app.get('/api/simulation/runs', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const decisionId = req.query.decisionId as string | undefined;
  const runs = await repo.getSimulationRuns(req.workspaceId!, decisionId);
  res.json(runs);
});

app.post(
  '/api/simulation/calculate',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('simulation:run'),
  async (req: AuthRequest, res: Response) => {
    const { params, scenario, decisionId, save } = req.body as {
      params?: SimulationParameters;
      scenario?: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test';
      decisionId?: string;
      save?: boolean;
    };

    const simParams: SimulationParameters = params || INITIAL_SIM_PARAMS;
    const simScenario = scenario || 'Base Case';
    const output = runScenarioAnalysis(simParams, simScenario);

    let savedRun = null;
    if (save !== false && decisionId) {
      const dec = await repo.getDecisionById(req.workspaceId!, decisionId);
      if (dec) {
        savedRun = await repo.saveSimulationRun({
          workspaceId: req.workspaceId!,
          run: {
            id: `sim-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            decisionId,
            scenarioName: simScenario,
            seed: output.convergence?.seed ?? simParams.seed ?? 101,
            iterations: output.convergence?.iterations ?? simParams.iterations ?? 1000,
            modelVersion: output.modelVersion || SIMULATION_MODEL_VERSION,
            params: simParams,
            correlations: simParams.correlations,
            distributions: simParams.distributions,
            output,
            createdByEmail: req.user!.email || '',
          },
        });

        await repo.appendAuditEvent({
          workspaceId: req.workspaceId!,
          userUid: req.user!.uid,
          userEmail: req.user!.email || '',
          action: 'SIMULATION_PERSISTED',
          entityType: 'simulation_run',
          entityId: savedRun.id,
          metadata: {
            decisionId,
            scenario: simScenario,
            expectedNPV: output.expectedNPV,
            probabilityOfProfitability: output.probabilityOfProfitability,
          },
        });
      }
    }

    res.json({ output, savedRun });
  }
);

// -------------------------------------------------------------
// DEPENDENCY ENGINE
// -------------------------------------------------------------

app.get('/api/dependencies', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const state = await repo.getDependencyState(req.workspaceId!);
  const integrity = detectCircularDependencies(state.variables);
  res.json({ ...state, integrity });
});

app.post(
  '/api/dependencies/propagate',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('dependency:modify'),
  async (req: AuthRequest, res: Response) => {
    const { variableId, newValue, changes, edgeWeights } = req.body as {
      variableId?: string;
      newValue?: number;
      changes?: Record<string, number>;
      edgeWeights?: Record<string, Record<string, number>>;
    };

    const hasMulti = changes && typeof changes === 'object' && Object.keys(changes).length > 0;
    if (!hasMulti && (!variableId || newValue === undefined)) {
      res.status(400).json({ error: 'Provide variableId + newValue or a changes map.' });
      return;
    }

    try {
      const state = await repo.getDependencyState(req.workspaceId!);
      const workingVars = JSON.parse(JSON.stringify(state.variables));
      if (edgeWeights && typeof edgeWeights === 'object') {
        for (const [srcId, targets] of Object.entries(edgeWeights)) {
          if (workingVars[srcId] && targets && typeof targets === 'object') {
            workingVars[srcId].edgeWeights = { ...(workingVars[srcId].edgeWeights || {}), ...targets };
          }
        }
      }

      const result = hasMulti
        ? propagateMultiVariableChanges(workingVars, changes!)
        : propagateVariableChange(workingVars, variableId!, Number(newValue));

      const updatedLog = [result.alert, ...state.impactLog].slice(0, 20);
      await repo.saveDependencyState({
        workspaceId: req.workspaceId!,
        variables: result.updatedNetwork,
        impactLog: updatedLog,
      });

      await repo.appendAuditEvent({
        workspaceId: req.workspaceId!,
        userUid: req.user!.uid,
        userEmail: req.user!.email || '',
        action: 'DEPENDENCY_PROPAGATED',
        entityType: 'dependency',
        entityId: result.alert.variableId,
        metadata: {
          previousState: {
            variableId: result.alert.variableId,
            previousValue: result.alert.previousValue,
          },
          resultingState: {
            newValue: result.alert.newValue,
            level: result.alert.level,
            affectedDownstreamCount: result.alert.affectedDownstreamCount,
            appliedChanges: result.alert.appliedChanges || { [result.alert.variableId]: result.alert.newValue },
          },
        },
      });

      if (result.alert.level === 'critical') {
        await repo.createNotification({
          workspaceId: req.workspaceId!,
          type: 'alert',
          title: `CRITICAL DEPENDENCY CASCADE (${result.alert.variableName})`,
          description: result.alert.impactSummary,
          relatedEntityType: 'dependency',
          relatedEntityId: result.alert.variableId,
        });
      }

      res.json({
        network: result.updatedNetwork,
        alert: result.alert,
        integrity: detectCircularDependencies(result.updatedNetwork),
      });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Propagation error' });
    }
  }
);

app.post(
  '/api/dependencies/reset',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('dependency:modify'),
  async (req: AuthRequest, res: Response) => {
    const defaults = (await import('./src/utils/dependencyEngine.ts')).getDefaultDependencyNetwork();
    await repo.saveDependencyState({
      workspaceId: req.workspaceId!,
      variables: defaults,
      impactLog: [],
    });
    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'DEPENDENCY_RESET',
      entityType: 'dependency',
      entityId: `dep-ws-${req.workspaceId!}`,
      metadata: { resetToDefaultBaseline: true },
    });
    res.json({ network: defaults, impactLog: [], integrity: detectCircularDependencies(defaults) });
  }
);

// -------------------------------------------------------------
// EXECUTION ROOM
// -------------------------------------------------------------

app.get('/api/execution/:decisionId', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const tasks = await repo.getExecutionTasks(req.workspaceId!, req.params.decisionId);
  res.json(tasks);
});

app.post(
  '/api/execution',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('execution:edit'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(ExecutionCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const created = await repo.createExecutionTask(req.workspaceId!, {
      ...parsed.data,
      changedByEmail: req.user!.email || '',
    });
    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'EXECUTION_TASK_CREATED',
      entityType: 'execution_task',
      entityId: created.id,
      metadata: { title: created.title, decisionId: created.decisionId, stage: created.stage },
    });
    res.status(201).json(created);
  }
);

app.post(
  '/api/execution/generate-from-council',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('execution:edit'),
  async (req: AuthRequest, res: Response) => {
    const decisionId = String(req.body?.decisionId || '');
    if (!decisionId) {
      res.status(400).json({ error: 'decisionId is required.' });
      return;
    }
    const councilRun = await repo.getLatestCouncilRun(req.workspaceId!, decisionId);
    if (!councilRun || councilRun.findings.length === 0) {
      res.status(400).json({ error: 'Execute the Agent Council for this decision before generating execution milestones.' });
      return;
    }

    const generated = [];
    const recommendations = councilRun.findings
      .flatMap((f) => f.recommendations.map((rec) => ({ agent: f.agentName, rec })))
      .slice(0, 5);

    for (let i = 0; i < recommendations.length; i++) {
      const targetDate = new Date(Date.now() + (i + 1) * 30 * 86_400_000).toISOString().split('T')[0];
      const task = await repo.createExecutionTask(req.workspaceId!, {
        decisionId,
        title: recommendations[i].rec.slice(0, 120),
        description: `Council directive synthesized by ${recommendations[i].agent}.`,
        owner: req.user!.email || 'Execution Lead',
        deadline: targetDate,
        stage: 'planned',
        priority: i === 0 ? 'critical' : 'high',
        budgetAllocated: 50000,
        linkedRecommendation: recommendations[i].agent,
        changedByEmail: req.user!.email || '',
      });
      generated.push(task);
    }

    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'EXECUTION_PLAN_GENERATED',
      entityType: 'decision',
      entityId: decisionId,
      metadata: { generatedTaskCount: generated.length },
    });

    res.status(201).json(generated);
  }
);

app.put(
  '/api/execution/:id',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('execution:edit'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(ExecutionUpdateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const priorList = await repo.getExecutionTasks(req.workspaceId!);
    const prior = priorList.find((t) => t.id === req.params.id);

    const updated = await repo.updateExecutionTask(req.workspaceId!, req.params.id, {
      ...parsed.data,
      changedByEmail: req.user!.email || '',
    });
    if (!updated) {
      res.status(404).json({ error: 'Execution task not found.' });
      return;
    }

    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'EXECUTION_TASK_UPDATED',
      entityType: 'execution_task',
      entityId: updated.id,
      metadata: {
        decisionId: updated.decisionId,
        previousState: prior ? { stage: prior.stage, progressPercentage: prior.progressPercentage } : null,
        resultingState: {
          stage: updated.stage,
          progressPercentage: updated.progressPercentage,
          blockersCount: updated.blockers.length,
        },
      },
    });

    res.json(updated);
  }
);

// -------------------------------------------------------------
// REALITY MONITOR, CALIBRATION & INSTITUTIONAL LESSONS
// -------------------------------------------------------------

app.get('/api/reality/lessons', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const decisionId = req.query.decisionId as string | undefined;
  const [allDecisions, allMetrics] = await Promise.all([
    repo.getDecisions(req.workspaceId!),
    repo.getRealityMetrics(req.workspaceId!),
  ]);
  const activeDecision = decisionId ? allDecisions.find((d) => d.id === decisionId) || null : null;
  res.json(extractInstitutionalLessons(allDecisions, allMetrics, activeDecision));
});

app.get('/api/reality/:decisionId', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const metrics = await repo.getRealityMetrics(req.workspaceId!, req.params.decisionId);
  res.json(metrics);
});

app.get('/api/reality/:decisionId/calibration', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const metrics = await repo.getRealityMetrics(req.workspaceId!, req.params.decisionId);
  res.json(summarizeCalibration(metrics));
});

app.post(
  '/api/reality',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('reality:record'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(RealityCreateSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const { decisionId, metricName, category, predictedValue, actualValue, unit, reportingPeriod, source, verificationStatus, rootCauseCategory, rootCauseAnalysis, lessonLearned } = parsed.data;
    const calc = computeRealityObservationMetrics(predictedValue, actualValue);

    const created = await repo.createRealityMetric(req.workspaceId!, {
      id: `real-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      decisionId,
      metricName,
      category,
      predictedValue,
      actualValue,
      absoluteError: calc.absoluteError,
      variancePct: calc.variancePct,
      forecastBias: calc.forecastBias,
      unit,
      observationDate: new Date().toISOString().split('T')[0],
      reportingPeriod,
      source,
      verificationStatus,
      status: calc.status,
      rootCauseCategory,
      rootCauseAnalysis,
      assumptionAccuracyRating: calc.assumptionAccuracyRating,
      lessonLearned,
      recordedByEmail: req.user!.email || '',
    });

    if (calc.variancePct !== null && Math.abs(calc.variancePct) >= 20) {
      await repo.createNotification({
        workspaceId: req.workspaceId!,
        type: 'alert',
        title: `REALITY VARIANCE ALERT (${calc.variancePct}%)`,
        description: `${metricName} diverged sharply from forecast (${predictedValue} vs ${actualValue} ${unit}).`,
        relatedEntityType: 'decision',
        relatedEntityId: decisionId,
      });
    }

    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'REALITY_OBSERVATION_LOGGED',
      entityType: 'reality_metric',
      entityId: created.id,
      metadata: {
        decisionId,
        metricName,
        variancePct: calc.variancePct,
        forecastBias: calc.forecastBias,
      },
    });

    res.status(201).json(created);
  }
);

// -------------------------------------------------------------
// GOVERNANCE & MULTI-REVIEWER BOARD APPROVALS
// -------------------------------------------------------------

app.get('/api/approvals/:decisionId', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const records = await repo.getApprovals(req.workspaceId!, req.params.decisionId);
  res.json(records);
});

app.post(
  '/api/approvals/request',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('decision:edit'),
  async (req: AuthRequest, res: Response) => {
    const decisionId = String(req.body?.decisionId || '').trim();
    if (!decisionId) {
      res.status(400).json({ error: 'decisionId is required.' });
      return;
    }
    const dec = await repo.getDecisionById(req.workspaceId!, decisionId);
    if (!dec) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }

    const settings = await repo.getSystemSettings(req.workspaceId!);
    const quorumRequired = settings.requireDualApproval ? 2 : 1;
    const nowIso = new Date().toISOString();
    const record: ApprovalRecord = {
      id: `appr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      decisionId: dec.id,
      decisionTitle: dec.title,
      decisionVersion: dec.version,
      requestedByEmail: req.user!.email || dec.decisionOwner,
      approverName: 'Board Review Queue',
      approverTitle: `Quorum ${quorumRequired} Required`,
      approverEmail: null,
      approvedAt: nowIso,
      status: 'pending',
      quorumRequired,
      votes: [],
      digitalSignature: 'PENDING-QUORUM',
      conditionsImposed: [],
      executiveMemo: String(req.body?.executiveMemo || `Formal ratification requested for ${dec.code} v${dec.version}.`),
    };

    const saved = await repo.saveApprovalRecord(req.workspaceId!, record);
    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'APPROVAL_REQUESTED',
      entityType: 'approval',
      entityId: saved.id,
      metadata: { decisionId: dec.id, decisionVersion: dec.version, quorumRequired },
    });
    await repo.createNotification({
      workspaceId: req.workspaceId!,
      type: 'info',
      title: `BOARD RATIFICATION REQUESTED (${dec.code})`,
      description: `${req.user!.email || 'Architect'} submitted v${dec.version} for governance quorum (${quorumRequired} sign-off required).`,
      relatedEntityType: 'decision',
      relatedEntityId: dec.id,
    });

    res.status(201).json(saved);
  }
);

app.post(
  '/api/approvals',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('approval:vote'),
  async (req: AuthRequest, res: Response) => {
    const parsed = parseBody(ApprovalVoteSchema, req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const { decisionId, approverName, approverTitle, vote, conditionsImposed, executiveMemo } = parsed.data;
    const dec = await repo.getDecisionById(req.workspaceId!, decisionId);
    if (!dec) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }

    const voteChoice = (vote
      ? vote
      : conditionsImposed && conditionsImposed.length > 0
      ? 'approve_with_conditions'
      : 'approve') as 'approve' | 'approve_with_conditions' | 'reject' | 'defer';

    if (voteChoice === 'approve' || voteChoice === 'approve_with_conditions') {
      const transitionCheck = canTransitionDecisionStatus(dec.status, 'approved');
      if (!transitionCheck.allowed) {
        res.status(400).json({ error: transitionCheck.reason });
        return;
      }
    }

    const settings = await repo.getSystemSettings(req.workspaceId!);
    const existingApprovals = await repo.getApprovals(req.workspaceId!, decisionId);
    const activeRecord = existingApprovals.find(
      (a) => a.status !== 'superseded' && (a.decisionVersion ?? dec.version) === dec.version
    );

    const nowIso = new Date().toISOString();
    const voteSignature = `KAIROS-SIG-${crypto
      .createHash('sha256')
      .update(`${decisionId}:${dec.version}:${req.user!.uid}:${voteChoice}:${nowIso}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase()}`;

    const newVote = {
      voterUid: req.user!.uid,
      voterEmail: req.user!.email || '',
      voterName: approverName || req.user!.email || 'Board Reviewer',
      voterRole: req.workspaceRole!,
      vote: voteChoice,
      comment: executiveMemo || 'Executive review logged.',
      conditions: Array.isArray(conditionsImposed) ? conditionsImposed : [],
      signature: voteSignature,
      votedAt: nowIso,
    };

    const govResult = evaluateApprovalGovernance({
      decisionCreatorUid: dec.createdByUid,
      voterUid: req.user!.uid,
      voterEmail: req.user!.email || '',
      existingVotes: activeRecord?.votes || [],
      newVote,
      settings,
    });

    if (!govResult.allowed) {
      res.status(403).json({ error: govResult.error });
      return;
    }

    const allConditions = Array.from(
      new Set(govResult.updatedVotes.flatMap((v) => v.conditions || []))
    );

    const updatedRecord: ApprovalRecord = {
      id: activeRecord?.id || `appr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      decisionId: dec.id,
      decisionTitle: dec.title,
      decisionVersion: dec.version,
      requestedByEmail: activeRecord?.requestedByEmail || dec.decisionOwner,
      approverName: newVote.voterName,
      approverTitle: approverTitle || req.workspaceRole!.toUpperCase(),
      approverEmail: newVote.voterEmail,
      approvedAt: nowIso,
      status: govResult.resultingStatus,
      quorumRequired: govResult.quorumRequired,
      votes: govResult.updatedVotes,
      digitalSignature: voteSignature,
      conditionsImposed: allConditions,
      executiveMemo: newVote.comment,
    };

    await repo.saveApprovalRecord(req.workspaceId!, updatedRecord);

    if (govResult.resultingStatus === 'approved' || govResult.resultingStatus === 'approved_with_conditions') {
      const transitionCheck = canTransitionDecisionStatus(dec.status, 'approved');
      if (transitionCheck.allowed) {
        await repo.updateDecision({
          workspaceId: req.workspaceId!,
          decisionId: dec.id,
          uid: req.user!.uid,
          email: req.user!.email || '',
          updates: { status: 'approved' },
          changeSummary: `Board governance reached ${govResult.resultingStatus} (quorum ${govResult.updatedVotes.length}/${govResult.quorumRequired})`,
        });
      }
    }

    await repo.appendAuditEvent({
      workspaceId: req.workspaceId!,
      userUid: req.user!.uid,
      userEmail: req.user!.email || '',
      action: 'GOVERNANCE_VOTE_CAST',
      entityType: 'approval',
      entityId: updatedRecord.id,
      metadata: {
        decisionId: dec.id,
        decisionVersion: dec.version,
        vote: voteChoice,
        resultingStatus: govResult.resultingStatus,
      },
    });

    res.status(201).json(updatedRecord);
  }
);

// -------------------------------------------------------------
// NOTIFICATIONS, AUDIT INTEGRITY, GLOBAL SEARCH & SETTINGS
// -------------------------------------------------------------

app.get('/api/notifications', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const list = await repo.getNotifications(req.workspaceId!);
  res.json(list);
});

app.post(
  '/api/notifications/:id/read',
  requireAuth,
  resolveWorkspaceContext,
  requireAnyPermission(['decision:edit', 'evidence:verify', 'execution:edit']),
  async (req: AuthRequest, res: Response) => {
    await repo.markNotificationRead(req.workspaceId!, req.params.id);
    res.json({ success: true });
  }
);

app.post(
  '/api/notifications/read-all',
  requireAuth,
  resolveWorkspaceContext,
  requireAnyPermission(['decision:edit', 'evidence:verify', 'execution:edit']),
  async (req: AuthRequest, res: Response) => {
    await repo.markAllNotificationsRead(req.workspaceId!);
    res.json({ success: true });
  }
);

app.get(
  '/api/audit',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('audit:verify'),
  async (req: AuthRequest, res: Response) => {
    const events = await repo.getAuditEvents(req.workspaceId!, 100);
    res.json(events);
  }
);

app.get(
  '/api/audit/verify',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('audit:verify'),
  async (req: AuthRequest, res: Response) => {
    const result = await repo.verifyWorkspaceAuditChain(req.workspaceId!);
    res.json(result);
  }
);

app.get('/api/settings', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const settings = await repo.getSystemSettings(req.workspaceId!);
  res.json(settings);
});

app.put(
  '/api/settings',
  requireAuth,
  resolveWorkspaceContext,
  requirePermission('settings:manage'),
  async (req: AuthRequest, res: Response) => {
    const current = await repo.getSystemSettings(req.workspaceId!);
    const policy = evaluateSettingsGovernancePolicy({
      actorRole: req.workspaceRole!,
      current,
      updates: req.body || {},
    });
    if (!policy.allowed) {
      res.status(policy.statusCode || 403).json({ error: policy.error });
      return;
    }

    const updated = await repo.updateSystemSettings({
      workspaceId: req.workspaceId!,
      uid: req.user!.uid,
      email: req.user!.email || '',
      updates: req.body,
    });
    res.json(updated);
  }
);

app.get('/api/settings/model-history', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const history = await repo.getModelConfigHistory(req.workspaceId!);
  res.json(history);
});

app.get('/api/search', requireAuth, resolveWorkspaceContext, async (req: AuthRequest, res: Response) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({
      decisions: [],
      evidence: [],
      evidenceDocuments: [],
      tasks: [],
      graphEntities: [],
      councilRuns: [],
      simulationRuns: [],
      realityMetrics: [],
    });
    return;
  }

  const [decs, evs, docs, tks, grp, cRuns, sRuns, rMetrics] = await Promise.all([
    repo.getDecisions(req.workspaceId!),
    repo.getEvidence(req.workspaceId!),
    repo.getEvidenceDocuments(req.workspaceId!),
    repo.getExecutionTasks(req.workspaceId!),
    repo.getGraph(req.workspaceId!),
    repo.getCouncilRuns(req.workspaceId!),
    repo.getSimulationRuns(req.workspaceId!),
    repo.getRealityMetrics(req.workspaceId!),
  ]);

  res.json({
    decisions: decs.filter((d) => `${d.code} ${d.title} ${d.problemStatement}`.toLowerCase().includes(q)).slice(0, 8),
    evidence: evs.filter((e) => `${e.title} ${e.extractedClaim} ${e.sourceDocument}`.toLowerCase().includes(q)).slice(0, 8),
    evidenceDocuments: docs
      .filter((doc) => `${doc.fileName} ${doc.extractedText.slice(0, 1200)}`.toLowerCase().includes(q))
      .slice(0, 6),
    tasks: tks.filter((t) => `${t.title} ${t.owner} ${t.description}`.toLowerCase().includes(q)).slice(0, 8),
    graphEntities: grp.entities.filter((g) => `${g.label} ${g.cluster}`.toLowerCase().includes(q)).slice(0, 8),
    councilRuns: cRuns
      .filter((c) => `${c.verdict || ''} ${c.synthesizedRecommendation}`.toLowerCase().includes(q))
      .slice(0, 6),
    simulationRuns: sRuns
      .filter((s) => `${s.scenarioName} ${s.output.modelNotes || ''}`.toLowerCase().includes(q))
      .slice(0, 6),
    realityMetrics: rMetrics
      .filter((r) => `${r.metricName} ${r.lessonLearned} ${r.rootCauseAnalysis}`.toLowerCase().includes(q))
      .slice(0, 6),
  });
});

app.use('/api', (_req, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  console.error(JSON.stringify({ level: 'error', event: 'unhandled_api_error', message }));
  if (res.headersSent) return;
  res.status(500).json({ error: message });
});

  return app;
}

// -------------------------------------------------------------
// VITE DEV SERVER & GRACEFUL SHUTDOWN
// -------------------------------------------------------------

async function bootstrap() {
  const app = createKairosApp();
  const isDev = process.env.NODE_ENV !== 'production';
  const port = Number(process.env.PORT || 3000);

  if (isDev) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (_req, res: Response) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`KAIROS v1.0 Strategic Decision OS active on http://0.0.0.0:${port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down KAIROS cleanly...`);
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.env.KAIROS_NO_LISTEN !== '1') {
  bootstrap().catch((err) => {
    console.error('Fatal server startup failure:', err);
  });
}
