/**
 * KAIROS v1.0 // Authenticated Client API Service
 * Uses Firebase ID Tokens + Workspace Tenant Headers for PostgreSQL persistence,
 * and falls back cleanly to isolated GET /api/demo/overview when unauthenticated.
 */

import { auth, authFetch } from '../lib/firebase';
import { runScenarioAnalysis } from '../utils/simulationEngine';
import {
  getDefaultDependencyNetwork,
  propagateMultiVariableChanges,
  propagateVariableChange,
} from '../utils/dependencyEngine';
import { evaluateDecisionScorecard } from '../utils/scorecard';
import { computeWhatChangedAlerts, extractInstitutionalLessons, summarizeCalibration } from '../utils/epistemic';
import type {
  ApprovalRecord,
  AuditChainVerification,
  AuditEventRecord,
  CalibrationSummary,
  CircularDependencyReport,
  CouncilRun,
  Decision,
  DecisionVersionRecord,
  DependencyImpactAlert,
  DependencyVariable,
  EvidenceContradiction,
  EvidenceDependencyGraphSummary,
  EvidenceDocumentRecord,
  EvidenceItem,
  ExecutionTask,
  GraphEntity,
  GraphRelationship,
  InstitutionalLesson,
  ModelConfigHistoryRecord,
  NotificationItem,
  RealityMetricTracking,
  SavedSimulationRun,
  ScorecardResult,
  SimulationOutput,
  SimulationParameters,
  SystemSettingsRecord,
  WhatChangedAlert,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceState,
  WorkspaceSummary,
} from '../types/kairos';

let activeWorkspaceId: number | null = null;

export function setActiveWorkspaceId(id: number | null) {
  activeWorkspaceId = id;
  if (id !== null) {
    try {
      localStorage.setItem('kairos_active_workspace_id', String(id));
    } catch {}
  }
}

export function getSavedWorkspaceId(): number | null {
  if (activeWorkspaceId !== null) return activeWorkspaceId;
  try {
    const raw = localStorage.getItem('kairos_active_workspace_id');
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

export function isUserSignedIn(): boolean {
  return Boolean(auth.currentUser);
}

export class ApiRequestError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.data = data;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const wsId = getSavedWorkspaceId();
  if (wsId !== null && !Number.isNaN(wsId)) {
    headers.set('x-workspace-id', String(wsId));
  }

  const res = await authFetch(path, { ...init, headers });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errMsg =
      (json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
        ? (json as { error: string }).error
        : null) || `Request failed (${res.status})`;
    throw new ApiRequestError(errMsg, res.status, json);
  }
  return json as T;
}

export interface DemoOverviewPayload {
  isDemoMode: true;
  decisions: Decision[];
  evidence: EvidenceItem[];
  evidenceDocuments?: EvidenceDocumentRecord[];
  contradictions: EvidenceContradiction[];
  graphEntities: GraphEntity[];
  graphRelationships: GraphRelationship[];
  councilRun: CouncilRun;
  councilRunsByDecision?: Record<string, CouncilRun>;
  simulationRuns: SavedSimulationRun[];
  dependencyNetwork: Record<string, DependencyVariable>;
  tasks: ExecutionTask[];
  realityMetrics: RealityMetricTracking[];
  approvals: ApprovalRecord[];
  notifications: NotificationItem[];
  scorecard: ScorecardResult;
  whatChanged: WhatChangedAlert[];
  calibration: CalibrationSummary;
  institutionalLessons?: InstitutionalLesson[];
}

export const KairosAPI = {
  async getHealth(): Promise<{
    status: string;
    service: string;
    timestamp: string;
    dbHealthy: boolean;
    aiEngineActive: boolean;
  }> {
    const res = await fetch('/api/health');
    const json = await res.json().catch(() => null);
    if (!json) throw new Error('Health endpoint unavailable.');
    return json;
  },

  async getDemoOverview(): Promise<DemoOverviewPayload> {
    const res = await fetch('/api/demo/overview');
    if (!res.ok) {
      throw new Error('Failed to load KAIROS Demo Sandbox.');
    }
    return (await res.json()) as DemoOverviewPayload;
  },

  async executeDemoCouncil(payload: {
    decision: Decision;
    evidence: EvidenceItem[];
    contradictions: EvidenceContradiction[];
    latestSimulation?: SavedSimulationRun | null;
    modelName?: string;
  }): Promise<CouncilRun & { warning?: string }> {
    const res = await fetch('/api/demo/council', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiRequestError(
        (json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
          ? (json as { error: string }).error
          : null) || `Demo council execution failed (${res.status})`,
        res.status,
        json
      );
    }
    return json as CouncilRun & { warning?: string };
  },

  async getWorkspace(): Promise<WorkspaceState & { settings?: SystemSettingsRecord; permissions?: string[] }> {
    return apiRequest('/api/workspace');
  },

  async logoutSession(): Promise<{ success: boolean; revoked: boolean }> {
    return apiRequest('/api/auth/logout', { method: 'POST' });
  },

  async createWorkspace(name: string, description = ''): Promise<WorkspaceSummary> {
    return apiRequest('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
  },

  async getWorkspaceMembers(): Promise<WorkspaceMemberRecord[]> {
    return apiRequest('/api/workspaces/members');
  },

  async inviteMember(email: string, role: WorkspaceRole): Promise<WorkspaceMemberRecord> {
    return apiRequest('/api/workspaces/members', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  },

  async updateMemberRole(membershipId: number, role: WorkspaceRole): Promise<WorkspaceMemberRecord> {
    return apiRequest(`/api/workspaces/members/${membershipId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  async getDecisions(): Promise<Decision[]> {
    return apiRequest('/api/decisions');
  },

  async createDecision(decision: Partial<Decision>): Promise<Decision> {
    return apiRequest('/api/decisions', {
      method: 'POST',
      body: JSON.stringify(decision),
    });
  },

  async updateDecision(
    id: string,
    updates: Partial<Decision> & { changeSummary?: string; confirmMaterialEdit?: boolean }
  ): Promise<Decision & { supersededPriorApprovals?: boolean; impactedAreas?: string[] }> {
    return apiRequest(`/api/decisions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  async deleteDecision(id: string): Promise<boolean> {
    await apiRequest(`/api/decisions/${id}`, { method: 'DELETE' });
    return true;
  },

  async getDecisionVersions(decisionId: string): Promise<
    (DecisionVersionRecord & {
      impactedArtifacts?: { type: string; id: string; title: string; reason: string }[];
      reSimulationRecommended?: boolean;
    })[]
  > {
    return apiRequest(`/api/decisions/${decisionId}/versions`);
  },

  async getDecisionScorecard(decisionId: string): Promise<ScorecardResult> {
    return apiRequest(`/api/decisions/${decisionId}/scorecard`);
  },

  async getWhatChanged(decisionId: string): Promise<WhatChangedAlert[]> {
    return apiRequest(`/api/decisions/${decisionId}/what-changed`);
  },

  async compareDecisions(decisionIds: string[]): Promise<
    {
      decision: Decision;
      scorecard: ScorecardResult;
      latestSimulation: SavedSimulationRun | null;
      expectedNPV?: number | null;
      p10NPV?: number | null;
      p50NPV?: number | null;
      p90NPV?: number | null;
      probabilityOfProfitability?: number | null;
      expectedIRR?: number | null;
      breakEvenMonth?: number | null;
      councilVerdict: string;
      consensusScore: number;
      evidenceCount: number;
      openContradictions: number;
      hardConstraintsCount?: number;
      openBlockersCount?: number;
      distinguishingAssumptions?: string[];
      tradeOffAssessment?: string;
    }[]
  > {
    return apiRequest('/api/decisions/compare', {
      method: 'POST',
      body: JSON.stringify({ decisionIds }),
    });
  },

  async getEvidence(decisionId?: string): Promise<EvidenceItem[]> {
    const q = decisionId ? `?decisionId=${encodeURIComponent(decisionId)}` : '';
    return apiRequest(`/api/evidence${q}`);
  },

  async getEvidenceDocuments(): Promise<EvidenceDocumentRecord[]> {
    return apiRequest('/api/evidence/documents');
  },

  async getEvidenceDocumentById(documentId: string): Promise<EvidenceDocumentRecord> {
    return apiRequest(`/api/evidence/documents/${encodeURIComponent(documentId)}`);
  },

  async deleteEvidenceDocument(documentId: string): Promise<{ deleted: boolean; id: string }> {
    return apiRequest(`/api/evidence/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
    });
  },

  async getEvidenceDependencies(decisionId?: string): Promise<EvidenceDependencyGraphSummary> {
    const q = decisionId ? `?decisionId=${encodeURIComponent(decisionId)}` : '';
    return apiRequest(`/api/evidence/dependencies${q}`);
  },

  async createEvidence(item: Partial<EvidenceItem>): Promise<{ item: EvidenceItem; newContradictions: EvidenceContradiction[] }> {
    return apiRequest('/api/evidence', {
      method: 'POST',
      body: JSON.stringify(item),
    });
  },

  async verifyEvidence(evidenceId: string, verificationStatus: EvidenceItem['verificationStatus']): Promise<EvidenceItem> {
    return apiRequest(`/api/evidence/${evidenceId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verificationStatus }),
    });
  },

  async updateEvidenceDependencies(
    evidenceId: string,
    dependsOnEvidenceIds: string[]
  ): Promise<{ item: EvidenceItem; dependencies: EvidenceDependencyGraphSummary }> {
    return apiRequest(`/api/evidence/${evidenceId}/dependencies`, {
      method: 'PATCH',
      body: JSON.stringify({ dependsOnEvidenceIds }),
    });
  },

  async uploadEvidenceDocument(file: File, decisionId: string): Promise<{
    document: EvidenceDocumentRecord;
    extracted: EvidenceItem[];
    sourceMode?: string;
    modelUsed?: string;
    promptVersion?: string;
    tokenUsage?: number;
    estimatedCostUsd?: number;
    warning?: string;
  }> {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in with Google to upload and persist research documents.');
    const token = await user.getIdToken();

    const form = new FormData();
    form.append('file', file);
    if (decisionId) form.append('decisionId', decisionId);
    form.append('autoExtract', 'true');

    const headers = new Headers();
    headers.set('Authorization', `Bearer ${token}`);
    const wsId = getSavedWorkspaceId();
    if (wsId !== null) headers.set('x-workspace-id', String(wsId));

    const res = await fetch('/api/evidence/upload', {
      method: 'POST',
      headers,
      body: form,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error || 'Document upload failed.');
    return json;
  },

  async extractEvidenceFromText(
    rawText: string,
    documentName: string,
    decisionId: string
  ): Promise<{
    extracted: EvidenceItem[];
    newContradictions: EvidenceContradiction[];
    sourceMode: string;
    modelUsed: string;
    promptVersion?: string;
    promptTokens?: number;
    outputTokens?: number;
    tokenUsage?: number;
    estimatedCostUsd?: number;
    warning?: string;
  }> {
    return apiRequest('/api/evidence/extract', {
      method: 'POST',
      body: JSON.stringify({ rawText, documentName, decisionId }),
    });
  },

  async getContradictions(decisionId?: string): Promise<EvidenceContradiction[]> {
    const q = decisionId ? `?decisionId=${encodeURIComponent(decisionId)}` : '';
    return apiRequest(`/api/contradictions${q}`);
  },

  async scanContradictions(decisionId: string): Promise<{ newlyDetected: number; contradictions: EvidenceContradiction[] }> {
    return apiRequest('/api/contradictions/scan', {
      method: 'POST',
      body: JSON.stringify({ decisionId }),
    });
  },

  async resolveContradiction(
    contradictionId: string,
    resolutionStatus: EvidenceContradiction['resolutionStatus'],
    resolutionNote: string
  ): Promise<EvidenceContradiction> {
    return apiRequest(`/api/contradictions/${contradictionId}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({ resolutionStatus, resolutionNote }),
    });
  },

  async getGraph(): Promise<{ entities: GraphEntity[]; relationships: GraphRelationship[] }> {
    return apiRequest('/api/graph');
  },

  async createGraphEntity(entity: Partial<GraphEntity>): Promise<GraphEntity> {
    return apiRequest('/api/graph/entities', {
      method: 'POST',
      body: JSON.stringify(entity),
    });
  },

  async createGraphRelationship(rel: Partial<GraphRelationship>): Promise<GraphRelationship> {
    return apiRequest('/api/graph/relationships', {
      method: 'POST',
      body: JSON.stringify(rel),
    });
  },

  async getCouncilRun(decisionId: string): Promise<CouncilRun> {
    return apiRequest(`/api/council/runs/${decisionId}`);
  },

  async executeCouncil(decisionId: string): Promise<CouncilRun & { warning?: string }> {
    return apiRequest('/api/council/execute', {
      method: 'POST',
      body: JSON.stringify({ decisionId }),
    });
  },

  async getSimulationRuns(decisionId?: string): Promise<SavedSimulationRun[]> {
    const q = decisionId ? `?decisionId=${encodeURIComponent(decisionId)}` : '';
    return apiRequest(`/api/simulation/runs${q}`);
  },

  async runSimulation(
    params: SimulationParameters,
    scenario: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test',
    decisionId?: string,
    save = false
  ): Promise<{ output: SimulationOutput; savedRun: SavedSimulationRun | null }> {
    if (!auth.currentUser) {
      return { output: runScenarioAnalysis(params, scenario), savedRun: null };
    }
    return apiRequest('/api/simulation/calculate', {
      method: 'POST',
      body: JSON.stringify({ params, scenario, decisionId, save }),
    });
  },

  async getDependencies(): Promise<{
    variables: Record<string, DependencyVariable>;
    impactLog: DependencyImpactAlert[];
    integrity: CircularDependencyReport;
  }> {
    return apiRequest('/api/dependencies');
  },

  async propagateDependency(
    variableId: string,
    newValue: number,
    localNetwork?: Record<string, DependencyVariable>
  ): Promise<{
    network: Record<string, DependencyVariable>;
    alert: DependencyImpactAlert;
    integrity?: CircularDependencyReport;
  }> {
    if (!auth.currentUser) {
      const res = propagateVariableChange(localNetwork || getDefaultDependencyNetwork(), variableId, newValue);
      return { network: res.updatedNetwork, alert: res.alert };
    }
    return apiRequest('/api/dependencies/propagate', {
      method: 'POST',
      body: JSON.stringify({ variableId, newValue }),
    });
  },

  async propagateMultiDependencies(
    changes: Record<string, number>,
    edgeWeights?: Record<string, Record<string, number>>,
    localNetwork?: Record<string, DependencyVariable>
  ): Promise<{
    network: Record<string, DependencyVariable>;
    alert: DependencyImpactAlert;
    integrity?: CircularDependencyReport;
  }> {
    if (!auth.currentUser) {
      const working = JSON.parse(
        JSON.stringify(localNetwork || getDefaultDependencyNetwork())
      ) as Record<string, DependencyVariable>;
      if (edgeWeights) {
        for (const [srcId, targets] of Object.entries(edgeWeights)) {
          if (working[srcId]) {
            working[srcId].edgeWeights = { ...(working[srcId].edgeWeights || {}), ...targets };
          }
        }
      }
      const res = propagateMultiVariableChanges(working, changes);
      return { network: res.updatedNetwork, alert: res.alert };
    }
    return apiRequest('/api/dependencies/propagate', {
      method: 'POST',
      body: JSON.stringify({ changes, edgeWeights }),
    });
  },

  async resetDependencies(): Promise<{
    network: Record<string, DependencyVariable>;
    impactLog: DependencyImpactAlert[];
    integrity: CircularDependencyReport;
  }> {
    return apiRequest('/api/dependencies/reset', { method: 'POST' });
  },

  async getExecutionTasks(decisionId?: string): Promise<ExecutionTask[]> {
    return apiRequest(`/api/execution/${decisionId || 'all'}`);
  },

  async createExecutionTask(task: Partial<ExecutionTask>): Promise<ExecutionTask> {
    return apiRequest('/api/execution', {
      method: 'POST',
      body: JSON.stringify(task),
    });
  },

  async generateExecutionFromCouncil(decisionId: string): Promise<ExecutionTask[]> {
    return apiRequest('/api/execution/generate-from-council', {
      method: 'POST',
      body: JSON.stringify({ decisionId }),
    });
  },

  async updateExecutionTask(
    id: string,
    updates: Partial<ExecutionTask> & { statusNote?: string }
  ): Promise<ExecutionTask> {
    return apiRequest(`/api/execution/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  async getRealityMetrics(decisionId?: string): Promise<RealityMetricTracking[]> {
    return apiRequest(`/api/reality/${decisionId || 'all'}`);
  },

  async getRealityCalibration(decisionId?: string): Promise<CalibrationSummary> {
    return apiRequest(`/api/reality/${decisionId || 'all'}/calibration`);
  },

  async getInstitutionalLessons(decisionId?: string): Promise<InstitutionalLesson[]> {
    const q = decisionId ? `?decisionId=${encodeURIComponent(decisionId)}` : '';
    return apiRequest(`/api/reality/lessons${q}`);
  },

  async createRealityObservation(obs: Partial<RealityMetricTracking>): Promise<RealityMetricTracking> {
    return apiRequest('/api/reality', {
      method: 'POST',
      body: JSON.stringify(obs),
    });
  },

  async getApprovals(decisionId: string): Promise<ApprovalRecord[]> {
    return apiRequest(`/api/approvals/${decisionId}`);
  },

  async requestApproval(decisionId: string, executiveMemo?: string): Promise<ApprovalRecord> {
    return apiRequest('/api/approvals/request', {
      method: 'POST',
      body: JSON.stringify({ decisionId, executiveMemo }),
    });
  },

  async submitApproval(payload: {
    decisionId: string;
    approverName: string;
    approverTitle: string;
    vote?: 'approve' | 'approve_with_conditions' | 'reject' | 'defer';
    conditionsImposed: string[];
    executiveMemo: string;
  }): Promise<ApprovalRecord> {
    return apiRequest('/api/approvals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getNotifications(): Promise<NotificationItem[]> {
    return apiRequest('/api/notifications');
  },

  async markNotificationRead(id: string): Promise<void> {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
  },

  async markAllNotificationsRead(): Promise<void> {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
  },

  async getAuditEvents(): Promise<AuditEventRecord[]> {
    return apiRequest('/api/audit');
  },

  async verifyAuditChain(): Promise<AuditChainVerification> {
    return apiRequest('/api/audit/verify');
  },

  async getSettings(): Promise<SystemSettingsRecord> {
    return apiRequest('/api/settings');
  },

  async updateSettings(updates: Partial<SystemSettingsRecord>): Promise<SystemSettingsRecord> {
    return apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  },

  async getModelConfigHistory(): Promise<ModelConfigHistoryRecord[]> {
    return apiRequest('/api/settings/model-history');
  },

  async globalSearch(query: string): Promise<{
    decisions: Decision[];
    evidence: EvidenceItem[];
    evidenceDocuments?: EvidenceDocumentRecord[];
    tasks: ExecutionTask[];
    graphEntities: GraphEntity[];
    councilRuns?: CouncilRun[];
    simulationRuns?: SavedSimulationRun[];
    realityMetrics?: RealityMetricTracking[];
  }> {
    return apiRequest(`/api/search?q=${encodeURIComponent(query)}`);
  },

  // Deterministic client helpers for Demo Sandbox mode
  computeLocalScorecard: evaluateDecisionScorecard,
  computeLocalWhatChanged: computeWhatChangedAlerts,
  summarizeLocalCalibration: summarizeCalibration,
  extractLocalInstitutionalLessons: extractInstitutionalLessons,
};
