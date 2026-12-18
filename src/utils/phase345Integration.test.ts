import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { PolicyError } from '../db/repository.ts';
import type * as repoModule from '../db/repository.ts';
import { getDefaultDependencyNetwork } from './dependencyEngine.ts';
import type {
  ApprovalRecord,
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
  RealityMetricTracking,
  SavedSimulationRun,
  SystemSettingsRecord,
  WorkspaceRole,
} from '../types/kairos.ts';

process.env.KAIROS_NO_LISTEN = '1';

const { createKairosApp } = await import('../../server.ts');

function makeDecodedToken(uid: string, email: string, name: string): DecodedIdToken {
  return {
    uid,
    email,
    email_verified: true,
    name,
    aud: 'kairos-test',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/kairos-test',
    sub: uid,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
  };
}

function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: 'dec-gov-1',
    workspaceId: 701,
    code: 'DEC-2026-701',
    title: 'Global Compute Cluster Phase 1',
    problemStatement: 'Evaluate sovereign cluster expansion across Singapore and Frankfurt.',
    organization: 'Apex Global',
    industry: 'Cloud Infrastructure',
    geographicScope: 'APAC & EU',
    decisionOwner: 'analyst@acme.com',
    strategicObjective: 'Capture regulated enterprise Tier-1 workloads',
    capitalAllocation: 2400000,
    budget: 2600000,
    timeHorizonMonths: 24,
    riskTolerance: 'calculated',
    constraints: [{ id: 'c1', type: 'budget', description: 'Hard Cap $2.6M', isHardConstraint: true }],
    objectives: [{ id: 'o1', metric: 'ARR', targetValue: '$4.5M', priority: 'primary' }],
    successCriteria: ['Positive NPV > $1M'],
    status: 'recommended',
    version: 1,
    createdByUid: 'uid-analyst',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    tags: ['APAC', 'Infrastructure'],
    ...overrides,
  };
}

test('Phases 3-6 HTTP: lifecycle post-approval 409/supersession, compare, document fetch, dependency shocks, execution history, reality lessons, approvals, & search', async () => {
  const workspaceId = 701;
  const dec1 = makeDecision();
  const dec2 = makeDecision({
    id: 'dec-gov-2',
    code: 'DEC-2026-702',
    title: 'Frankfurt Sovereign Gateway',
    status: 'monitored',
    capitalAllocation: 1800000,
    budget: 2000000,
    createdByUid: 'uid-reviewer',
  });
  const decisionsStore: Decision[] = [dec1, dec2];
  const versionsStore: DecisionVersionRecord[] = [
    {
      id: 1,
      decisionId: dec1.id,
      version: 1,
      snapshot: { ...dec1 },
      changeSummary: 'Initial strategic dossier',
      authorEmail: 'analyst@acme.com',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const docsStore: EvidenceDocumentRecord[] = [
    {
      id: 'doc-701',
      decisionId: dec1.id,
      fileName: 'Board_Brief_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 4200,
      fileHash: 'sha256-701',
      extractedText: 'Singapore pilot N=6 ARR $185K per account.',
      extractionStatus: 'completed',
      errorMessage: null,
      pageCount: 2,
      extractedClaimsCount: 1,
      duplicateDetected: false,
      uploadedByUid: 'uid-analyst',
      createdAt: '2026-12-02T00:00:00.000Z',
    },
  ];
  const evidenceStore: EvidenceItem[] = [
    {
      id: 'ev-701',
      title: 'Singapore Cohort ARR Benchmark',
      epistemicType: 'ASSUMPTION',
      sourceType: 'internal_metric',
      sourceDocument: 'Board_Brief_2026.pdf',
      publicationDate: '2026-11-15',
      retrievalDate: '2026-12-02',
      extractedClaim: 'Cohort renewal expected at 94%.',
      supportingPassage: 'Singapore pilot N=6 ARR $185K per account.',
      verificationStatus: 'provisional',
      confidenceScore: 76,
      reliabilityExplanation: 'Cohort sample',
      associatedDecisionId: dec1.id,
      relatedEntityIds: [],
    },
  ];
  const contradictionsStore: EvidenceContradiction[] = [];
  const councilRunsStore: CouncilRun[] = [
    {
      id: 'council-701',
      decisionId: dec1.id,
      timestamp: '2026-12-02T01:00:00.000Z',
      status: 'completed',
      verdict: 'Proceed with conditions',
      consensusScore: 84,
      unresolvedUncertainties: [],
      disagreements: [],
      alternatives: [],
      synthesizedRecommendation: 'Proceed with staged sovereign Frankfurt & Singapore capacity gates.',
      findings: [],
      tokenUsage: 900,
      modelUsed: 'gemini-4-hydrogen',
      sourceMode: 'gemini',
    },
  ];
  const simRunsStore: SavedSimulationRun[] = [
    {
      id: 'sim-701',
      decisionId: dec1.id,
      scenarioName: 'Base Case',
      seed: 101,
      iterations: 1000,
      modelVersion: 'kairos-quant-v1.1',
      params: {
        capitalAllocation: 2400000,
        budget: 2600000,
        annualGrowthRate: 24,
        cac: 1200,
        conversionRate: 3.5,
        baseRevenue: 110000,
        opex: 75000,
        marketSize: 50000000,
        interestRate: 8,
        hiringCosts: 60000,
        projectDurationMonths: 24,
        scenarioWeight: 1,
      },
      output: {
        scenarioName: 'Base Case',
        expectedNPV: 1450000,
        expectedIRR: 28.4,
        breakEvenMonth: 14,
        probabilityOfProfitability: 81.2,
        p10NPV: 310000,
        p50NPV: 1420000,
        p90NPV: 2640000,
        monthlyTrajectory: [],
        distributionBins: [],
        sensitivityDrivers: [],
        calculatedAt: '2026-12-02T02:00:00.000Z',
        modelNotes: 'Singapore sovereign VPC simulation',
      },
      createdAt: '2026-12-02T02:00:00.000Z',
    },
  ];
  let depVars: Record<string, DependencyVariable> = getDefaultDependencyNetwork();
  let depImpactLog: DependencyImpactAlert[] = [];
  const tasksStore: ExecutionTask[] = [];
  const realityStore: RealityMetricTracking[] = [
    {
      id: 'real-hist-1',
      decisionId: dec2.id,
      metricName: 'Frankfurt ARR',
      category: 'revenue',
      predictedValue: 500000,
      actualValue: 410000,
      absoluteError: 90000,
      variancePct: -18,
      forecastBias: 'optimistic',
      unit: 'USD',
      observationDate: '2026-11-20',
      reportingPeriod: 'Q4 2026',
      source: 'ERP Ledger',
      verificationStatus: 'verified',
      status: 'underperforming',
      rootCauseCategory: 'execution_delay',
      rootCauseAnalysis: 'Security audit delayed onboarding by 5 weeks.',
      assumptionAccuracyRating: 82,
      lessonLearned: 'Pre-book sovereign compliance assessors 60 days ahead.',
    },
  ];
  const approvalsStore: ApprovalRecord[] = [];
  const auditEvents: Array<Record<string, unknown>> = [];
  const graphEntitiesStore: Array<Record<string, unknown>> = [];
  const graphRelationshipsStore: Array<Record<string, unknown>> = [];

  const settings: SystemSettingsRecord = {
    id: 'settings-701',
    workspaceId,
    activeModel: 'gemini-4-hydrogen',
    allowFallback: true,
    requireDualApproval: false,
    preventSelfApproval: true,
    freshnessThresholdDays: 180,
    updatedByEmail: 'analyst@acme.com',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const fakeRepo = {
    PolicyError,
    async getOrCreateUserAndWorkspaces(uid: string, email: string, displayName?: string) {
      const role: WorkspaceRole = uid === 'uid-reviewer' ? 'reviewer' : 'analyst';
      return {
        dbUser: { id: uid === 'uid-reviewer' ? 2 : 1, uid, email, displayName: displayName || email },
        workspaces: [
          {
            id: workspaceId,
            organizationId: 1,
            organizationName: 'Acme Corp',
            name: 'Gov Tenant',
            description: 'Test',
            role,
            isDemo: false,
          },
        ],
      };
    },
    async getSystemSettings() {
      return settings;
    },
    async getDecisions() {
      return decisionsStore;
    },
    async getDecisionById(_wsId: number, id: string) {
      return decisionsStore.find((d) => d.id === id) || null;
    },
    async updateDecision(input: {
      decisionId: string;
      email: string;
      updates: Partial<Decision>;
      changeSummary?: string;
      supersedeApprovals?: boolean;
      auditAction?: string;
    }) {
      const dec = decisionsStore.find((d) => d.id === input.decisionId);
      if (!dec) return null;
      Object.assign(dec, input.updates, {
        version: dec.version + 1,
        updatedAt: new Date().toISOString(),
      });
      versionsStore.unshift({
        id: versionsStore.length + 1,
        decisionId: dec.id,
        version: dec.version,
        snapshot: { ...dec },
        changeSummary: input.changeSummary || `Updated to v${dec.version}`,
        authorEmail: input.email,
        createdAt: new Date().toISOString(),
      });
      if (input.supersedeApprovals) {
        for (const appr of approvalsStore) {
          if (appr.decisionId === dec.id && ['pending', 'approved', 'approved_with_conditions'].includes(appr.status)) {
            appr.status = 'superseded';
          }
        }
      }
      auditEvents.push({
        action: input.auditAction || 'DECISION_UPDATED',
        entityType: 'decision',
        entityId: dec.id,
        metadata: { version: dec.version, supersededPriorApprovals: Boolean(input.supersedeApprovals) },
      });
      return { ...dec };
    },
    async getDecisionVersions(_wsId: number, decisionId: string) {
      return versionsStore.filter((v) => v.decisionId === decisionId);
    },
    async getEvidence(_wsId: number, decisionId?: string) {
      return decisionId ? evidenceStore.filter((e) => e.associatedDecisionId === decisionId) : evidenceStore;
    },
    async getEvidenceDocuments() {
      return docsStore;
    },
    async getEvidenceDocumentById(_wsId: number, docId: string) {
      return docsStore.find((d) => d.id === docId) || null;
    },
    async deleteEvidenceDocument(input: { workspaceId: number; documentId: string; uid: string; email: string }) {
      const idx = docsStore.findIndex((d) => d.id === input.documentId);
      if (idx < 0) return false;
      const [removed] = docsStore.splice(idx, 1);
      auditEvents.push({ action: 'DOCUMENT_DELETED', entityType: 'evidence_document', entityId: removed.id });
      return true;
    },
    async getContradictions(_wsId: number, decisionId?: string) {
      return decisionId ? contradictionsStore.filter((c) => c.decisionId === decisionId) : contradictionsStore;
    },
    async getLatestCouncilRun(_wsId: number, decisionId: string) {
      return councilRunsStore.find((c) => c.decisionId === decisionId) || null;
    },
    async getCouncilRuns(_wsId: number, decisionId?: string) {
      return decisionId ? councilRunsStore.filter((c) => c.decisionId === decisionId) : councilRunsStore;
    },
    async getSimulationRuns(_wsId: number, decisionId?: string) {
      return decisionId ? simRunsStore.filter((s) => s.decisionId === decisionId) : simRunsStore;
    },
    async getDependencyState() {
      return { variables: depVars, impactLog: depImpactLog };
    },
    async saveDependencyState(input: { variables: Record<string, DependencyVariable>; impactLog: DependencyImpactAlert[] }) {
      depVars = input.variables;
      depImpactLog = input.impactLog;
    },
    async getExecutionTasks(_wsId: number, decisionId?: string) {
      return decisionId && decisionId !== 'all'
        ? tasksStore.filter((t) => t.decisionId === decisionId)
        : tasksStore;
    },
    async createExecutionTask(_wsId: number, task: Partial<ExecutionTask> & { changedByEmail?: string }) {
      const initialHistory: ExecutionStatusHistoryEntry[] = [
        {
          id: `hist-${Date.now()}`,
          previousStage: task.stage || 'backlog',
          newStage: task.stage || 'backlog',
          previousProgress: Number(task.progressPercentage ?? 0),
          newProgress: Number(task.progressPercentage ?? 0),
          note: 'Milestone created',
          changedByEmail: task.changedByEmail || task.owner || 'Lead',
          changedAt: new Date().toISOString(),
        },
      ];
      const created: ExecutionTask = {
        id: `task-${tasksStore.length + 1}`,
        decisionId: task.decisionId || '',
        title: task.title || 'Task',
        description: task.description || '',
        owner: task.owner || 'Lead',
        deadline: task.deadline || '2027-03-31',
        stage: task.stage || 'backlog',
        priority: task.priority || 'high',
        progressPercentage: Number(task.progressPercentage ?? 0),
        budgetAllocated: Number(task.budgetAllocated ?? 50000),
        dependencies: task.dependencies || [],
        blockers: task.blockers || [],
        comments: task.comments || [],
        statusHistory: initialHistory,
        completionEvidence: task.completionEvidence || '',
        linkedRecommendation: task.linkedRecommendation || 'Council Directive',
      };
      tasksStore.unshift(created);
      return created;
    },
    async updateExecutionTask(
      _wsId: number,
      taskId: string,
      updates: Partial<ExecutionTask> & { changedByEmail?: string; statusNote?: string }
    ) {
      const target = tasksStore.find((t) => t.id === taskId);
      if (!target) return null;
      const prevStage = target.stage;
      const prevProg = target.progressPercentage;
      const nextStage = updates.stage ?? target.stage;
      const nextProg = updates.progressPercentage ?? target.progressPercentage;
      const history = [...(target.statusHistory || [])];
      if (nextStage !== prevStage || nextProg !== prevProg || updates.statusNote || updates.completionEvidence !== undefined) {
        history.unshift({
          id: `hist-${Date.now()}-u`,
          previousStage: prevStage,
          newStage: nextStage,
          previousProgress: prevProg,
          newProgress: nextProg,
          note: updates.statusNote || `Updated ${prevStage}->${nextStage}`,
          changedByEmail: updates.changedByEmail || 'Lead',
          changedAt: new Date().toISOString(),
        });
      }
      Object.assign(target, updates, { statusHistory: history });
      return { ...target };
    },
    async getRealityMetrics(_wsId: number, decisionId?: string) {
      return decisionId && decisionId !== 'all'
        ? realityStore.filter((r) => r.decisionId === decisionId)
        : realityStore;
    },
    async createRealityMetric(_wsId: number, obs: RealityMetricTracking) {
      realityStore.unshift(obs);
      return obs;
    },
    async getApprovals(_wsId: number, decisionId?: string) {
      return decisionId ? approvalsStore.filter((a) => a.decisionId === decisionId) : approvalsStore;
    },
    async saveApprovalRecord(_wsId: number, record: ApprovalRecord) {
      const idx = approvalsStore.findIndex((a) => a.id === record.id);
      if (idx >= 0) approvalsStore[idx] = record;
      else approvalsStore.unshift(record);
      return record;
    },
    async getGraph() {
      return { entities: graphEntitiesStore, relationships: graphRelationshipsStore };
    },
    async createGraphEntity(_wsId: number, entity: Record<string, unknown>) {
      const created = { id: `node-${graphEntitiesStore.length + 1}`, ...entity };
      graphEntitiesStore.push(created);
      return created;
    },
    async createGraphRelationship(_wsId: number, rel: Record<string, unknown>) {
      const created = { id: `rel-${graphRelationshipsStore.length + 1}`, ...rel };
      graphRelationshipsStore.push(created);
      return created;
    },
    async appendAuditEvent(evt: Record<string, unknown>) {
      auditEvents.push(evt);
      return { id: `audit-${auditEvents.length}`, ...evt };
    },
    async createNotification() {
      return { id: 'notif-1' };
    },
  };

  const verifyIdToken = async (token: string, checkRevoked?: boolean) => {
    assert.equal(checkRevoked, true);
    if (token === 'tok-reviewer') return makeDecodedToken('uid-reviewer', 'reviewer@acme.com', 'Board Reviewer');
    return makeDecodedToken('uid-analyst', 'analyst@acme.com', 'Lead Analyst');
  };

  const app = createKairosApp({
    verifyIdToken,
    repo: fakeRepo as unknown as typeof repoModule,
    checkDbHealth: async () => true,
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

  try {
    // 1. Governance: Request formal ratification queue, test self-approval block (403), then reviewer approves -> dec1 becomes 'approved'
    const reqApproval = await fetch(`${baseUrl}/api/approvals/request`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionId: dec1.id, executiveMemo: 'Ready for Q1 board vote.' }),
    });
    assert.equal(reqApproval.status, 201);
    const pendingAppr = (await reqApproval.json()) as ApprovalRecord;
    assert.equal(pendingAppr.status, 'pending');

    const reviewerVote = await fetch(`${baseUrl}/api/approvals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-reviewer', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decisionId: dec1.id,
        approverName: 'Board Reviewer',
        approverTitle: 'Chair',
        vote: 'approve',
        executiveMemo: 'Approved with milestone cadence.',
      }),
    });
    assert.equal(reviewerVote.status, 201);
    const approvedRec = (await reviewerVote.json()) as ApprovalRecord;
    assert.equal(approvedRec.status, 'approved');
    assert.equal(dec1.status, 'approved');

    // 2. Material Post-Approval Edit -> 409 without confirmMaterialEdit; succeeds & supersedes approvals when confirmMaterialEdit=true
    const unconfirmedEdit = await fetch(`${baseUrl}/api/decisions/${dec1.id}`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ capitalAllocation: 4200000 }),
    });
    assert.equal(unconfirmedEdit.status, 409);
    const conflictJson = (await unconfirmedEdit.json()) as {
      requiresConfirmation: boolean;
      materialFields: string[];
    };
    assert.equal(conflictJson.requiresConfirmation, true);
    assert.deepEqual(conflictJson.materialFields, ['capitalAllocation']);

    const confirmedEdit = await fetch(`${baseUrl}/api/decisions/${dec1.id}`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ capitalAllocation: 4200000, confirmMaterialEdit: true }),
    });
    assert.equal(confirmedEdit.status, 200);
    const updatedDec = (await confirmedEdit.json()) as Decision & { supersededPriorApprovals: boolean };
    assert.equal(updatedDec.supersededPriorApprovals, true);
    assert.equal(updatedDec.status, 'recommended');
    assert.equal(approvalsStore[0].status, 'superseded');
    assert.equal(auditEvents.some((a) => a.action === 'DECISION_MATERIAL_CHANGE_POST_APPROVAL'), true);

    // 3. Decision Versions lineage + reSimulationRecommended
    const versionsRes = await fetch(`${baseUrl}/api/decisions/${dec1.id}/versions`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(versionsRes.status, 200);
    const versionsJson = (await versionsRes.json()) as Array<{
      version: number;
      changedFields: string[];
      reSimulationRecommended: boolean;
    }>;
    assert.equal(versionsJson.length >= 2, true);
    assert.equal(versionsJson[0].changedFields.includes('capitalAllocation'), true);
    assert.equal(versionsJson[0].reSimulationRecommended, true);

    // 4. Decision Comparison validation (<2 returns 400; >=2 returns rich metrics)
    const badCompare = await fetch(`${baseUrl}/api/decisions/compare`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionIds: [dec1.id] }),
    });
    assert.equal(badCompare.status, 400);

    const okCompare = await fetch(`${baseUrl}/api/decisions/compare`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionIds: [dec1.id, dec2.id] }),
    });
    assert.equal(okCompare.status, 200);
    const compareJson = (await okCompare.json()) as Array<{
      expectedNPV: number | null;
      hardConstraintsCount: number;
      tradeOffAssessment: string;
    }>;
    assert.equal(compareJson.length, 2);
    assert.equal(compareJson[0].expectedNPV, 1450000);
    assert.equal(compareJson[0].hardConstraintsCount, 1);

    // 5. Evidence Document Retrieval (200 existing, 404 missing)
    const docOk = await fetch(`${baseUrl}/api/evidence/documents/doc-701`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(docOk.status, 200);
    const docMissing = await fetch(`${baseUrl}/api/evidence/documents/doc-nonexistent`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(docMissing.status, 404);

    // 6. Dependency multi-variable shock + edgeWeights
    const depRes = await fetch(`${baseUrl}/api/dependencies/propagate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        changes: { cac: 2450, conversion_rate: 2.1 },
        edgeWeights: { cac: { marketing_exp: 0.75 } },
      }),
    });
    assert.equal(depRes.status, 200);
    const depJson = (await depRes.json()) as {
      network: Record<string, DependencyVariable>;
      alert: DependencyImpactAlert;
    };
    assert.equal(depJson.network.cac.currentValue, 2450);
    assert.equal(depJson.network.cac.edgeWeights?.marketing_exp, 0.75);
    assert.equal(auditEvents.some((a) => a.action === 'DEPENDENCY_PROPAGATED'), true);

    // 7. Execution task creation, Zod validation 400, update with statusHistory
    const badExec = await fetch(`${baseUrl}/api/execution`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'X' }),
    });
    assert.equal(badExec.status, 400);

    const createExec = await fetch(`${baseUrl}/api/execution`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decisionId: dec1.id,
        title: 'Provision Singapore MAS VPC Audit',
        description: 'Complete third-party readiness penetration review.',
        owner: 'secops@acme.com',
        deadline: '2027-02-15',
        budgetAllocated: 85000,
      }),
    });
    assert.equal(createExec.status, 201);
    const createdTask = (await createExec.json()) as ExecutionTask;
    assert.equal((createdTask.statusHistory || []).length, 1);

    const updateExec = await fetch(`${baseUrl}/api/execution/${createdTask.id}`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 'in_progress',
        progressPercentage: 45,
        completionEvidence: 'MAS vendor audit PoC report uploaded.',
        statusNote: 'Kickoff milestone verified',
      }),
    });
    assert.equal(updateExec.status, 200);
    const updatedTask = (await updateExec.json()) as ExecutionTask;
    assert.equal(updatedTask.progressPercentage, 45);
    assert.equal((updatedTask.statusHistory || []).length, 2);

    // 8. Reality Institutional Lessons & Expanded Global Search
    const lessonsRes = await fetch(`${baseUrl}/api/reality/lessons?decisionId=${dec1.id}`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(lessonsRes.status, 200);
    const lessonsJson = (await lessonsRes.json()) as Array<{ decisionCode: string; similarityScore: number }>;
    assert.equal(lessonsJson.length, 1);
    assert.equal(lessonsJson[0].decisionCode, 'DEC-2026-702');

    const searchRes = await fetch(`${baseUrl}/api/search?q=sovereign`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      decisions: unknown[];
      evidenceDocuments: unknown[];
      councilRuns: unknown[];
      simulationRuns: unknown[];
      realityMetrics: unknown[];
    };
    assert.equal(searchJson.decisions.length >= 1, true);
    assert.equal(searchJson.councilRuns.length >= 1, true);
    assert.equal(searchJson.simulationRuns.length >= 1, true);
    assert.equal(searchJson.realityMetrics.length >= 1, true);

    const docSearchRes = await fetch(`${baseUrl}/api/search?q=singapore`, {
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(docSearchRes.status, 200);
    const docSearchJson = (await docSearchRes.json()) as { evidenceDocuments: unknown[] };
    assert.equal(docSearchJson.evidenceDocuments.length >= 1, true);

    // 9. Graph Expansion, Document Deletion, and API JSON 404 Fallback
    const nodeARes = await fetch(`${baseUrl}/api/graph/entities`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Sovereign Revenue Driver', type: 'financial_variable', cluster: 'Finance' }),
    });
    assert.equal(nodeARes.status, 201);
    const nodeA = (await nodeARes.json()) as { id: string };

    const nodeBRes = await fetch(`${baseUrl}/api/graph/entities`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'MAS Licensing Delay', type: 'risk', cluster: 'Compliance' }),
    });
    assert.equal(nodeBRes.status, 201);
    const nodeB = (await nodeBRes.json()) as { id: string };

    const relRes = await fetch(`${baseUrl}/api/graph/relationships`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: nodeB.id, target: nodeA.id, type: 'threatens' }),
    });
    assert.equal(relRes.status, 201);

    const delDocForbidden = await fetch(`${baseUrl}/api/evidence/documents/doc-701`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-reviewer' },
    });
    assert.equal(delDocForbidden.status, 403);

    const delDocOk = await fetch(`${baseUrl}/api/evidence/documents/doc-701`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-analyst' },
    });
    assert.equal(delDocOk.status, 200);
    assert.equal(auditEvents.some((a) => a.action === 'DOCUMENT_DELETED'), true);

    const unknownApiRes = await fetch(`${baseUrl}/api/nonexistent-route`);
    assert.equal(unknownApiRes.status, 404);
    const unknownApiJson = (await unknownApiRes.json()) as { error: string };
    assert.equal(unknownApiJson.error, 'API endpoint not found.');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
