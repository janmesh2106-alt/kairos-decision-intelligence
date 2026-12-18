/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AlertTriangle, X, LogIn } from 'lucide-react';
import { auth, logOut, signInWithGoogle } from './lib/firebase';
import { NavigationSidebar, type NavViewId } from './components/NavigationSidebar';
import { ExecutiveHeader } from './components/ExecutiveHeader';
import { CreateDecisionModal } from './components/CreateDecisionModal';
import { CommandPalette } from './components/CommandPalette';
import { OnboardingModal } from './components/OnboardingModal';

import { CommandCentreView } from './components/views/CommandCentreView';
import { DecisionLabView } from './components/views/DecisionLabView';
import { IntelligenceNetworkView } from './components/views/IntelligenceNetworkView';
import { AgentCouncilView } from './components/views/AgentCouncilView';
import { SimulationChamberView } from './components/views/SimulationChamberView';
import { DependencyEngineView } from './components/views/DependencyEngineView';
import { ExecutionRoomView } from './components/views/ExecutionRoomView';
import { RealityMonitorView } from './components/views/RealityMonitorView';
import { ResearchLibraryView } from './components/views/ResearchLibraryView';
import { DecisionArchiveView } from './components/views/DecisionArchiveView';
import { SettingsView } from './components/views/SettingsView';

import { ApiRequestError, KairosAPI, setActiveWorkspaceId } from './services/api';
import { buildStarterGraphForDecision, INITIAL_SIM_PARAMS } from './data/seedData';
import { deriveSimulationParamsForDecision, runScenarioAnalysis } from './utils/simulationEngine';
import type {
  ApprovalRecord,
  AuditEventRecord,
  CircularDependencyReport,
  CouncilRun,
  Decision,
  DecisionVersionRecord,
  DependencyImpactAlert,
  DependencyVariable,
  EvidenceContradiction,
  EvidenceDocumentRecord,
  EvidenceItem,
  ExecutionTask,
  GraphEntity,
  GraphRelationship,
  InstitutionalLesson,
  NotificationItem,
  RealityMetricTracking,
  SavedSimulationRun,
  ScorecardResult,
  SimulationParameters,
  SystemSettingsRecord,
  WhatChangedAlert,
  WorkspaceState,
} from './types/kairos';

const DEFAULT_DEMO_WORKSPACE: WorkspaceState = {
  currentWorkspace: 'KAIROS Demo Sandbox',
  isDemoMode: true,
  isAuthenticated: false,
  workspaces: ['KAIROS Demo Sandbox'],
  currentUser: {
    name: 'Executive Guest',
    email: 'guest@kairos-sandbox.local',
    role: 'Demo Sandbox Strategist',
    accessTier: 'SANDBOX SESSION',
  },
  systemStatus: 'nominal',
};

export default function App() {
  const [currentView, setCurrentView] = useState<NavViewId>('command_centre');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return false;
      return localStorage.getItem('kairos_onboarding_done') !== '1';
    } catch {
      return false;
    }
  });
  const [statusBanner, setStatusBanner] = useState<{ type: 'error' | 'info'; message: string } | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceState>(DEFAULT_DEMO_WORKSPACE);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [activeDecision, setActiveDecision] = useState<Decision | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [evidenceDocuments, setEvidenceDocuments] = useState<EvidenceDocumentRecord[]>([]);
  const [contradictions, setContradictions] = useState<EvidenceContradiction[]>([]);
  const [graphData, setGraphData] = useState<{ entities: GraphEntity[]; relationships: GraphRelationship[] }>({
    entities: [],
    relationships: [],
  });
  const [councilRun, setCouncilRun] = useState<CouncilRun | null>(null);
  const [demoCouncilRuns, setDemoCouncilRuns] = useState<Record<string, CouncilRun>>({});
  const [demoAllApprovals, setDemoAllApprovals] = useState<ApprovalRecord[]>([]);
  const [savedSimulations, setSavedSimulations] = useState<SavedSimulationRun[]>([]);
  const [bridgedSimParams, setBridgedSimParams] = useState<SimulationParameters | null>(null);
  const [dependencyNetwork, setDependencyNetwork] = useState<Record<string, DependencyVariable> | null>(null);
  const [dependencyImpactLog, setDependencyImpactLog] = useState<DependencyImpactAlert[]>([]);
  const [dependencyIntegrity, setDependencyIntegrity] = useState<CircularDependencyReport | null>(null);
  const [tasks, setTasks] = useState<ExecutionTask[]>([]);
  const [realityMetrics, setRealityMetrics] = useState<RealityMetricTracking[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [decisionVersions, setDecisionVersions] = useState<DecisionVersionRecord[]>([]);
  const [scorecard, setScorecard] = useState<ScorecardResult | null>(null);
  const [whatChanged, setWhatChanged] = useState<WhatChangedAlert[]>([]);
  const [institutionalLessons, setInstitutionalLessons] = useState<InstitutionalLesson[]>([]);
  const [pendingMaterialEdit, setPendingMaterialEdit] = useState<{
    id: string;
    updates: Partial<Decision> & { changeSummary?: string };
    materialFields: string[];
    impactedAreas: string[];
  } | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [currentView]);

  const notifyError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Operation failed.';
    setStatusBanner({ type: 'error', message: msg });
  };

  const loadDecisionDetails = useCallback(
    async (
      dec: Decision,
      isAuthenticated: boolean,
      allDecisions: Decision[],
      allEv: EvidenceItem[],
      allContr: EvidenceContradiction[],
      allTasks: ExecutionTask[],
      allReality: RealityMetricTracking[],
      allSims: SavedSimulationRun[],
      councilMapOverride?: Record<string, CouncilRun>,
      approvalsPoolOverride?: ApprovalRecord[]
    ) => {
      if (!isAuthenticated) {
        const decEv = allEv.filter((e) => e.associatedDecisionId === dec.id);
        const decContr = allContr.filter((c) => c.decisionId === dec.id);
        const decTasks = allTasks.filter((t) => t.decisionId === dec.id);
        const decReality = allReality.filter((r) => r.decisionId === dec.id);
        const decSims = allSims.filter((s) => s.decisionId === dec.id);
        const activeRunMap = councilMapOverride || demoCouncilRuns;
        const nextCouncilRun = activeRunMap[dec.id] || null;
        const activeApprPool = approvalsPoolOverride || demoAllApprovals;

        setCouncilRun(nextCouncilRun);
        setApprovals(activeApprPool.filter((a) => a.decisionId === dec.id));
        setScorecard(
          KairosAPI.computeLocalScorecard({
            decision: dec,
            evidence: decEv,
            contradictions: decContr,
            councilRun: nextCouncilRun,
            simulationRuns: decSims,
            tasks: decTasks,
            realityMetrics: decReality,
          })
        );
        setWhatChanged(
          KairosAPI.computeLocalWhatChanged({
            decisionId: dec.id,
            evidence: decEv,
            contradictions: decContr,
            realityMetrics: decReality,
            simulationRuns: decSims,
            dependencyAlerts: dependencyImpactLog,
          })
        );
        setInstitutionalLessons(KairosAPI.extractLocalInstitutionalLessons(allDecisions, allReality, dec));
        return;
      }

      try {
        const [cr, sc, wc, ap, vers, lessons] = await Promise.all([
          KairosAPI.getCouncilRun(dec.id),
          KairosAPI.getDecisionScorecard(dec.id),
          KairosAPI.getWhatChanged(dec.id),
          KairosAPI.getApprovals(dec.id),
          KairosAPI.getDecisionVersions(dec.id),
          KairosAPI.getInstitutionalLessons(dec.id),
        ]);
        setCouncilRun(cr);
        setScorecard(sc);
        setWhatChanged(wc);
        setApprovals(ap);
        setDecisionVersions(vers);
        setInstitutionalLessons(lessons);
      } catch (err) {
        notifyError(err);
      }
    },
    [demoCouncilRuns, demoAllApprovals, dependencyImpactLog]
  );

  const loadAllState = useCallback(async (signedIn: boolean) => {
    setIsLoading(true);
    try {
      if (!signedIn) {
        const demo = await KairosAPI.getDemoOverview();
        const firstDec = demo.decisions[0] || null;
        const runsMap: Record<string, CouncilRun> =
          demo.councilRunsByDecision ||
          (demo.councilRun ? { [demo.councilRun.decisionId]: demo.councilRun } : {});
        const initialRun = firstDec ? runsMap[firstDec.id] || demo.councilRun || null : null;

        setWorkspace(DEFAULT_DEMO_WORKSPACE);
        setDecisions(demo.decisions);
        setActiveDecision(firstDec);
        setEvidence(demo.evidence);
        setEvidenceDocuments(demo.evidenceDocuments || []);
        setContradictions(demo.contradictions);
        setGraphData({ entities: demo.graphEntities, relationships: demo.graphRelationships });
        setDemoCouncilRuns(runsMap);
        setCouncilRun(initialRun);
        setSavedSimulations(demo.simulationRuns);
        setDependencyNetwork(demo.dependencyNetwork);
        setTasks(demo.tasks);
        setRealityMetrics(demo.realityMetrics);
        setDemoAllApprovals(demo.approvals || []);
        setApprovals(firstDec ? (demo.approvals || []).filter((a) => a.decisionId === firstDec.id) : []);
        setNotifications(demo.notifications);
        setScorecard(demo.scorecard);
        setWhatChanged(demo.whatChanged);
        setInstitutionalLessons(
          demo.institutionalLessons ||
            KairosAPI.extractLocalInstitutionalLessons(demo.decisions, demo.realityMetrics, firstDec)
        );
        setAuditEvents([]);
        setDecisionVersions([]);
        setSettings(null);
      } else {
        const ws = await KairosAPI.getWorkspace();
        if (ws.currentWorkspaceId) setActiveWorkspaceId(ws.currentWorkspaceId);
        setWorkspace(ws);
        if (ws.settings) setSettings(ws.settings);

        const canReadAudit = Array.isArray(ws.permissions) && ws.permissions.includes('audit:verify');
        const [decs, ev, docs, contr, gr, sims, dep, tsk, rm, notifs, audits] = await Promise.all([
          KairosAPI.getDecisions(),
          KairosAPI.getEvidence(),
          KairosAPI.getEvidenceDocuments(),
          KairosAPI.getContradictions(),
          KairosAPI.getGraph(),
          KairosAPI.getSimulationRuns(),
          KairosAPI.getDependencies(),
          KairosAPI.getExecutionTasks(),
          KairosAPI.getRealityMetrics(),
          KairosAPI.getNotifications(),
          canReadAudit ? KairosAPI.getAuditEvents().catch(() => []) : Promise.resolve([]),
        ]);

        setDecisions(decs);
        setEvidence(ev);
        setEvidenceDocuments(docs);
        setContradictions(contr);
        setGraphData(gr);
        setSavedSimulations(sims);
        setDependencyNetwork(dep.variables);
        setDependencyImpactLog(dep.impactLog);
        setDependencyIntegrity(dep.integrity);
        setTasks(tsk);
        setRealityMetrics(rm);
        setNotifications(notifs);
        setAuditEvents(audits);

        const firstDec = decs[0] || null;
        setActiveDecision(firstDec);
        if (firstDec) {
          const [cr, sc, wc, ap, vers, lessons] = await Promise.all([
            KairosAPI.getCouncilRun(firstDec.id),
            KairosAPI.getDecisionScorecard(firstDec.id),
            KairosAPI.getWhatChanged(firstDec.id),
            KairosAPI.getApprovals(firstDec.id),
            KairosAPI.getDecisionVersions(firstDec.id),
            KairosAPI.getInstitutionalLessons(firstDec.id),
          ]);
          setCouncilRun(cr);
          setScorecard(sc);
          setWhatChanged(wc);
          setApprovals(ap);
          setDecisionVersions(vers);
          setInstitutionalLessons(lessons);
        } else {
          setCouncilRun(null);
          setScorecard(null);
          setWhatChanged([]);
          setApprovals([]);
          setDecisionVersions([]);
          setInstitutionalLessons(await KairosAPI.getInstitutionalLessons().catch(() => []));
        }
      }
    } catch (err) {
      notifyError(err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      loadAllState(Boolean(user));
    });
    return () => unsub();
  }, [loadAllState]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      setStatusBanner(null);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleSignOut = async () => {
    await KairosAPI.logoutSession().catch(() => {});
    await logOut();
    setActiveWorkspaceId(null);
  };

  const handleSwitchWorkspace = async (workspaceId: number) => {
    setActiveWorkspaceId(workspaceId);
    await loadAllState(true);
  };

  const handleCreateWorkspace = async (name: string) => {
    try {
      const ws = await KairosAPI.createWorkspace(name);
      setActiveWorkspaceId(ws.id);
      await loadAllState(true);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleSelectDecision = async (d: Decision) => {
    setBridgedSimParams(null);
    setActiveDecision(d);
    await loadDecisionDetails(
      d,
      workspace.isAuthenticated,
      decisions,
      evidence,
      contradictions,
      tasks,
      realityMetrics,
      savedSimulations
    );
  };

  const requireAuthForMutation = (): boolean => {
    if (!workspace.isAuthenticated) {
      setStatusBanner({
        type: 'info',
        message: 'Sign in with Google to persist workspace files, approvals, and governance actions to Cloud SQL PostgreSQL.',
      });
      return false;
    }
    return true;
  };

  const handleCreateDecision = async (newDecData: Partial<Decision>) => {
    if (!workspace.isAuthenticated) {
      const nowIso = new Date().toISOString();
      const decId = `dec-sandbox-${Date.now()}`;
      const year = new Date().getFullYear();
      const maxSeq = decisions.reduce((max, d) => {
        const m = String(d.code || '').match(/DEC-\d{4}-(\d+)/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 100);
      const code = `DEC-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
      const newDec: Decision = {
        id: decId,
        code,
        title: (newDecData.title || 'Custom Strategic Decision').trim(),
        problemStatement: newDecData.problemStatement || '',
        organization: newDecData.organization || 'Independent Organization',
        industry: newDecData.industry || 'Enterprise Strategy',
        geographicScope: newDecData.geographicScope || 'Global',
        decisionOwner: newDecData.decisionOwner || 'Executive Sponsor',
        strategicObjective: newDecData.strategicObjective || '',
        capitalAllocation: Number(newDecData.capitalAllocation ?? 1000000),
        budget: Number(newDecData.budget ?? newDecData.capitalAllocation ?? 1000000),
        timeHorizonMonths: Number(newDecData.timeHorizonMonths ?? 24),
        riskTolerance: newDecData.riskTolerance || 'calculated',
        constraints: newDecData.constraints || [],
        objectives: newDecData.objectives || [],
        successCriteria: newDecData.successCriteria || [],
        tags: newDecData.tags || ['Strategy'],
        status: 'draft',
        version: 1,
        isDemo: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const starterGraph = buildStarterGraphForDecision(newDec);
      const nextDecisions = [newDec, ...decisions];
      setDecisions(nextDecisions);
      setActiveDecision(newDec);
      setBridgedSimParams(null);
      setGraphData((prev) => ({
        entities: [...starterGraph.entities, ...prev.entities],
        relationships: [...starterGraph.relationships, ...prev.relationships],
      }));
      setCouncilRun(null);
      setApprovals([]);
      setScorecard(
        KairosAPI.computeLocalScorecard({
          decision: newDec,
          evidence: [],
          contradictions: [],
          councilRun: null,
          simulationRuns: [],
          tasks: [],
          realityMetrics: [],
        })
      );
      setWhatChanged([]);
      setInstitutionalLessons(KairosAPI.extractLocalInstitutionalLessons(nextDecisions, realityMetrics, newDec));
      setCurrentView('decision_lab');
      setStatusBanner({
        type: 'info',
        message: `Formulated ${newDec.code} (${newDec.industry} • ${newDec.geographicScope}) in Demo Sandbox — open Agent Council & click CONVENE COUNCIL for a tailored 7-agent verdict.`,
      });
      return;
    }

    try {
      const created = await KairosAPI.createDecision(newDecData);
      setDecisions((prev) => [created, ...prev]);
      setActiveDecision(created);
      setBridgedSimParams(null);
      setCurrentView('decision_lab');
      const [gr, notifs, audits, sc, vers] = await Promise.all([
        KairosAPI.getGraph(),
        KairosAPI.getNotifications(),
        KairosAPI.getAuditEvents().catch(() => []),
        KairosAPI.getDecisionScorecard(created.id),
        KairosAPI.getDecisionVersions(created.id),
      ]);
      setGraphData(gr);
      setNotifications(notifs);
      setAuditEvents(audits);
      setScorecard(sc);
      setDecisionVersions(vers);
      setCouncilRun(null);
    } catch (err) {
      notifyError(err);
    }
  };

  const applyDecisionUpdate = async (
    id: string,
    updates: Partial<Decision> & { changeSummary?: string; confirmMaterialEdit?: boolean }
  ) => {
    const updated = await KairosAPI.updateDecision(id, updates);
    setDecisions((prev) => prev.map((d) => (d.id === id ? updated : d)));
    if (activeDecision?.id === id) {
      setActiveDecision(updated);
      const [vers, sc, ap, notifs, audits] = await Promise.all([
        KairosAPI.getDecisionVersions(id),
        KairosAPI.getDecisionScorecard(id),
        KairosAPI.getApprovals(id),
        KairosAPI.getNotifications(),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setDecisionVersions(vers);
      setScorecard(sc);
      setApprovals(ap);
      setNotifications(notifs);
      setAuditEvents(audits);
    }
    if (updated.supersededPriorApprovals) {
      setStatusBanner({
        type: 'info',
        message: `Material revision saved for ${updated.code} (v${updated.version}). Prior board approvals were marked superseded; re-ratification recommended.`,
      });
    }
  };

  const handleUpdateDecision = async (
    id: string,
    updates: Partial<Decision> & { changeSummary?: string; confirmMaterialEdit?: boolean }
  ) => {
    if (!workspace.isAuthenticated) {
      const target = decisions.find((d) => d.id === id);
      if (!target) return;
      const updated: Decision = {
        ...target,
        ...updates,
        version: (target.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      const nextDecisions = decisions.map((d) => (d.id === id ? updated : d));
      setDecisions(nextDecisions);
      if (activeDecision?.id === id) {
        setActiveDecision(updated);
        await loadDecisionDetails(
          updated,
          false,
          nextDecisions,
          evidence,
          contradictions,
          tasks,
          realityMetrics,
          savedSimulations
        );
      }
      return;
    }
    try {
      await applyDecisionUpdate(id, updates);
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        err.status === 409 &&
        err.data &&
        typeof err.data === 'object' &&
        (err.data as { requiresConfirmation?: boolean }).requiresConfirmation
      ) {
        const data = err.data as { materialFields?: string[]; impactedAreas?: string[] };
        setPendingMaterialEdit({
          id,
          updates,
          materialFields: data.materialFields || [],
          impactedAreas: data.impactedAreas || [],
        });
        return;
      }
      notifyError(err);
    }
  };

  const handleAddEvidence = async (item: Partial<EvidenceItem>) => {
    if (!workspace.isAuthenticated) {
      const decId = item.associatedDecisionId || activeDecision?.id || '';
      const created: EvidenceItem = {
        id: `evi-sandbox-${Date.now()}`,
        title: item.title || 'Custom Evidence Claim',
        epistemicType: item.epistemicType || 'FACT',
        sourceType: item.sourceType || 'market_research',
        sourceDocument: item.sourceDocument || 'Sandbox Intelligence Note',
        sourceUrl: item.sourceUrl,
        publicationDate: item.publicationDate || new Date().toISOString().slice(0, 10),
        retrievalDate: new Date().toISOString().slice(0, 10),
        extractedClaim: item.extractedClaim || item.title || '',
        supportingPassage: item.supportingPassage || '',
        verificationStatus: item.verificationStatus || 'provisional',
        confidenceScore: item.confidenceScore ?? 72,
        reliabilityExplanation: item.reliabilityExplanation || 'Added in Demo Sandbox session',
        associatedDecisionId: decId,
        relatedEntityIds: [],
        isDemo: true,
      };
      const nextEv = [created, ...evidence];
      setEvidence(nextEv);
      if (activeDecision && activeDecision.id === decId) {
        await loadDecisionDetails(
          activeDecision,
          false,
          decisions,
          nextEv,
          contradictions,
          tasks,
          realityMetrics,
          savedSimulations
        );
      }
      return;
    }
    try {
      const { item: created, newContradictions } = await KairosAPI.createEvidence(item);
      setEvidence((prev) => [created, ...prev]);
      if (newContradictions.length > 0) {
        setContradictions((prev) => [...newContradictions, ...prev]);
      }
      const [gr, notifs, audits] = await Promise.all([
        KairosAPI.getGraph(),
        KairosAPI.getNotifications(),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setGraphData(gr);
      setNotifications(notifs);
      setAuditEvents(audits);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleExtractFromText = async (rawText: string, docName: string) => {
    if (!activeDecision) return;
    if (!workspace.isAuthenticated) {
      const lines = rawText
        .split(/\r?\n|(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 20)
        .slice(0, 4);
      const sourceLines = lines.length > 0 ? lines : [rawText.trim()];
      const createdItems: EvidenceItem[] = sourceLines.map((line, i) => {
        const lower = line.toLowerCase();
        const epistemicType: EvidenceItem['epistemicType'] = lower.includes('assume')
          ? 'ASSUMPTION'
          : lower.includes('hypothesis') || lower.includes('may ') || lower.includes('could ')
          ? 'HYPOTHESIS'
          : lower.includes('recommend') || lower.includes('should ')
          ? 'RECOMMENDATION'
          : 'FACT';
        return {
          id: `evi-sandbox-${Date.now()}-${i}`,
          title: `${docName || 'Research Note'} — Claim #${i + 1}`,
          epistemicType,
          sourceType: 'market_research',
          sourceDocument: docName || 'Sandbox_Excerpt.txt',
          publicationDate: new Date().toISOString().slice(0, 10),
          retrievalDate: new Date().toISOString().slice(0, 10),
          extractedClaim: line,
          supportingPassage: line,
          verificationStatus: epistemicType === 'FACT' ? 'provisional' : 'unverified',
          confidenceScore: epistemicType === 'FACT' ? 76 : 58,
          reliabilityExplanation: 'Segmented from pasted excerpt in Demo Sandbox session',
          associatedDecisionId: activeDecision.id,
          relatedEntityIds: [],
          isDemo: true,
        };
      });
      const nextEv = [...createdItems, ...evidence];
      setEvidence(nextEv);
      await loadDecisionDetails(
        activeDecision,
        false,
        decisions,
        nextEv,
        contradictions,
        tasks,
        realityMetrics,
        savedSimulations
      );
      setStatusBanner({
        type: 'info',
        message: `Added ${createdItems.length} classified claim(s) to ${activeDecision.code} in Demo Sandbox. Re-run Agent Council to incorporate them into the verdict.`,
      });
      return;
    }
    try {
      const res = await KairosAPI.extractEvidenceFromText(rawText, docName, activeDecision.id);
      setEvidence((prev) => [...res.extracted, ...prev]);
      if (res.newContradictions.length > 0) {
        setContradictions((prev) => [...res.newContradictions, ...prev]);
      }
      if (res.warning) {
        setStatusBanner({ type: 'info', message: res.warning });
      } else {
        setStatusBanner({
          type: 'info',
          message: `Extracted ${res.extracted.length} epistemic claim(s) via ${res.sourceMode} (${res.modelUsed}, ${(res.tokenUsage || 0).toLocaleString()} tokens, $${(res.estimatedCostUsd || 0).toFixed(4)}).`,
        });
      }
      const [gr, sc] = await Promise.all([
        KairosAPI.getGraph(),
        KairosAPI.getDecisionScorecard(activeDecision.id),
      ]);
      setGraphData(gr);
      setScorecard(sc);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleUploadEvidenceFile = async (file: File) => {
    if (!activeDecision || !requireAuthForMutation()) return;
    try {
      const res = await KairosAPI.uploadEvidenceDocument(file, activeDecision.id);
      setEvidenceDocuments((prev) => [res.document, ...prev]);
      if (res.extracted.length > 0) {
        setEvidence((prev) => [...res.extracted, ...prev]);
      }
      if (res.warning) {
        setStatusBanner({ type: 'info', message: res.warning });
      } else if (res.sourceMode) {
        setStatusBanner({
          type: 'info',
          message: `Ingested "${res.document.fileName}" (${res.extracted.length} claims via ${res.sourceMode}, ${(res.tokenUsage || 0).toLocaleString()} tokens).`,
        });
      }
      const [contr, sc, audits] = await Promise.all([
        KairosAPI.getContradictions(),
        KairosAPI.getDecisionScorecard(activeDecision.id),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setContradictions(contr);
      setScorecard(sc);
      setAuditEvents(audits);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleDeleteEvidenceDocument = async (docId: string) => {
    if (!requireAuthForMutation()) return;
    try {
      await KairosAPI.deleteEvidenceDocument(docId);
      setEvidenceDocuments((prev) => prev.filter((d) => d.id !== docId));
      setAuditEvents(await KairosAPI.getAuditEvents().catch(() => []));
    } catch (err) {
      notifyError(err);
    }
  };

  const handleAddGraphEntity = async (entity: Partial<GraphEntity>) => {
    if (!requireAuthForMutation()) return;
    try {
      const created = await KairosAPI.createGraphEntity({
        ...entity,
        decisionId: activeDecision?.id || null,
      });
      setGraphData((prev) => ({
        ...prev,
        entities: [...prev.entities, created],
      }));
    } catch (err) {
      notifyError(err);
    }
  };

  const handleAddGraphRelationship = async (rel: Partial<GraphRelationship>) => {
    if (!requireAuthForMutation()) return;
    try {
      const created = await KairosAPI.createGraphRelationship(rel);
      setGraphData((prev) => ({
        ...prev,
        relationships: [...prev.relationships, created],
      }));
    } catch (err) {
      notifyError(err);
    }
  };

  const handleVerifyEvidence = async (evidenceId: string, status: EvidenceItem['verificationStatus']) => {
    if (!requireAuthForMutation()) return;
    try {
      const updated = await KairosAPI.verifyEvidence(evidenceId, status);
      setEvidence((prev) => prev.map((e) => (e.id === evidenceId ? updated : e)));
      if (activeDecision) {
        setScorecard(await KairosAPI.getDecisionScorecard(activeDecision.id));
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleUpdateEvidenceDependencies = async (evidenceId: string, dependsOnEvidenceIds: string[]) => {
    if (!requireAuthForMutation()) return;
    try {
      const res = await KairosAPI.updateEvidenceDependencies(evidenceId, dependsOnEvidenceIds);
      setEvidence((prev) => prev.map((e) => (e.id === evidenceId ? res.item : e)));
      if (activeDecision) {
        const [sc, wc] = await Promise.all([
          KairosAPI.getDecisionScorecard(activeDecision.id),
          KairosAPI.getWhatChanged(activeDecision.id),
        ]);
        setScorecard(sc);
        setWhatChanged(wc);
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleResolveContradiction = async (
    contradictionId: string,
    resolutionStatus: EvidenceContradiction['resolutionStatus'],
    note: string
  ) => {
    if (!requireAuthForMutation()) return;
    try {
      const updated = await KairosAPI.resolveContradiction(contradictionId, resolutionStatus, note);
      setContradictions((prev) => prev.map((c) => (c.id === contradictionId ? updated : c)));
      if (activeDecision) {
        setScorecard(await KairosAPI.getDecisionScorecard(activeDecision.id));
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleScanContradictions = async () => {
    if (!activeDecision || !requireAuthForMutation()) return;
    try {
      const res = await KairosAPI.scanContradictions(activeDecision.id);
      setContradictions((prev) => {
        const others = prev.filter((c) => c.decisionId !== activeDecision.id);
        return [...res.contradictions, ...others];
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const handleExecuteCouncil = async (decisionId: string) => {
    if (!workspace.isAuthenticated) {
      const targetDec = decisions.find((d) => d.id === decisionId) || activeDecision;
      if (!targetDec) return;
      try {
        const decEv = evidence.filter((e) => e.associatedDecisionId === decisionId);
        const decContr = contradictions.filter((c) => c.decisionId === decisionId);
        const latestSim = savedSimulations.find((s) => s.decisionId === decisionId) || null;
        const result = await KairosAPI.executeDemoCouncil({
          decision: targetDec,
          evidence: decEv,
          contradictions: decContr,
          latestSimulation: latestSim,
          modelName: settings?.activeModel || 'gemini-4-hydrogen',
        });

        const nextRunsMap = { ...demoCouncilRuns, [decisionId]: result };
        setDemoCouncilRuns(nextRunsMap);
        setCouncilRun(result);

        const nextStatus =
          targetDec.status === 'draft' || targetDec.status === 'investigating' || targetDec.status === 'simulating'
            ? 'recommended'
            : targetDec.status;
        const updatedDec: Decision = { ...targetDec, status: nextStatus, updatedAt: new Date().toISOString() };
        const nextDecisions = decisions.map((d) => (d.id === decisionId ? updatedDec : d));
        setDecisions(nextDecisions);
        setActiveDecision(updatedDec);

        await loadDecisionDetails(
          updatedDec,
          false,
          nextDecisions,
          evidence,
          contradictions,
          tasks,
          realityMetrics,
          savedSimulations,
          nextRunsMap
        );

        setStatusBanner({
          type: 'info',
          message:
            result.warning ||
            `Council issued "${result.verdict}" (${result.consensusScore}% consensus) for ${updatedDec.code} (${updatedDec.industry} • ${updatedDec.geographicScope}).`,
        });
      } catch (err) {
        notifyError(err);
      }
      return;
    }

    try {
      const result = await KairosAPI.executeCouncil(decisionId);
      setCouncilRun(result);
      if (result.warning) {
        setStatusBanner({ type: 'info', message: result.warning });
      }
      const [updatedDecisions, sc, notifs, audits] = await Promise.all([
        KairosAPI.getDecisions(),
        KairosAPI.getDecisionScorecard(decisionId),
        KairosAPI.getNotifications(),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setDecisions(updatedDecisions);
      const updated = updatedDecisions.find((d) => d.id === decisionId);
      if (updated) setActiveDecision(updated);
      setScorecard(sc);
      setNotifications(notifs);
      setAuditEvents(audits);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleSaveSimulation = async (
    params: SimulationParameters,
    scenario: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test'
  ) => {
    if (!activeDecision) return;
    if (!workspace.isAuthenticated) {
      const output = runScenarioAnalysis(params, scenario);
      const newRun: SavedSimulationRun = {
        id: `demo-sim-${Date.now()}`,
        decisionId: activeDecision.id,
        scenarioName: scenario,
        seed: output.convergence?.seed ?? params.seed ?? 101,
        iterations: output.convergence?.iterations ?? params.iterations ?? 1000,
        modelVersion: output.modelVersion || 'kairos-quant-v1.1',
        params,
        correlations: params.correlations,
        distributions: params.distributions,
        output,
        createdByEmail: 'demo@kairos-sandbox.local',
        createdAt: new Date().toISOString(),
      };
      const nextSims = [newRun, ...savedSimulations];
      setSavedSimulations(nextSims);
      await loadDecisionDetails(
        activeDecision,
        false,
        decisions,
        evidence,
        contradictions,
        tasks,
        realityMetrics,
        nextSims
      );
      setStatusBanner({
        type: 'info',
        message: `Attached ${scenario} Monte Carlo simulation (Expected NPV $${(output.expectedNPV / 1_000_000).toFixed(2)}M, P(Profit) ${output.probabilityOfProfitability}%) to ${activeDecision.code}.`,
      });
      return;
    }
    try {
      const res = await KairosAPI.runSimulation(params, scenario, activeDecision.id, true);
      if (res.savedRun) {
        setSavedSimulations((prev) => [res.savedRun!, ...prev]);
        setScorecard(await KairosAPI.getDecisionScorecard(activeDecision.id));
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleExportDependencyToSimulation = (bridgedParams: SimulationParameters) => {
    setBridgedSimParams({ ...INITIAL_SIM_PARAMS, ...bridgedParams });
    setCurrentView('simulation_chamber');
    setStatusBanner({
      type: 'info',
      message: 'Dependency Engine shock parameters bridged into Monte Carlo Simulation Chamber.',
    });
  };

  const handleRequestApproval = async (decisionId: string, executiveMemo?: string) => {
    if (!requireAuthForMutation()) return;
    try {
      await KairosAPI.requestApproval(decisionId, executiveMemo);
      const [ap, notifs, audits] = await Promise.all([
        KairosAPI.getApprovals(decisionId),
        KairosAPI.getNotifications(),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setApprovals(ap);
      setNotifications(notifs);
      setAuditEvents(audits);
      setStatusBanner({
        type: 'info',
        message: 'Board ratification request logged in governance queue and audit ledger.',
      });
    } catch (err) {
      notifyError(err);
    }
  };

  const handleSubmitApproval = async (payload: {
    decisionId: string;
    approverName: string;
    approverTitle: string;
    vote?: 'approve' | 'approve_with_conditions' | 'reject' | 'defer';
    conditionsImposed: string[];
    executiveMemo: string;
  }) => {
    if (!requireAuthForMutation()) return;
    try {
      await KairosAPI.submitApproval(payload);
      const [updatedDecisions, ap, sc, audits] = await Promise.all([
        KairosAPI.getDecisions(),
        KairosAPI.getApprovals(payload.decisionId),
        KairosAPI.getDecisionScorecard(payload.decisionId),
        KairosAPI.getAuditEvents().catch(() => []),
      ]);
      setDecisions(updatedDecisions);
      const updated = updatedDecisions.find((d) => d.id === payload.decisionId);
      if (updated) setActiveDecision(updated);
      setApprovals(ap);
      setScorecard(sc);
      setAuditEvents(audits);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleAddTask = async (task: Partial<ExecutionTask>) => {
    if (!requireAuthForMutation()) return;
    try {
      const created = await KairosAPI.createExecutionTask(task);
      setTasks((prev) => [...prev, created]);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleGenerateTasksFromCouncil = async (decisionId: string) => {
    if (!requireAuthForMutation()) return;
    try {
      const generated = await KairosAPI.generateExecutionFromCouncil(decisionId);
      setTasks((prev) => [...prev, ...generated]);
    } catch (err) {
      notifyError(err);
    }
  };

  const handleUpdateTask = async (taskId: string, updates: Partial<ExecutionTask> & { statusNote?: string }) => {
    if (!requireAuthForMutation()) return;
    try {
      const updated = await KairosAPI.updateExecutionTask(taskId, updates);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    } catch (err) {
      notifyError(err);
    }
  };

  const handleAddRealityObservation = async (obs: Partial<RealityMetricTracking>) => {
    if (!requireAuthForMutation()) return;
    try {
      const created = await KairosAPI.createRealityObservation(obs);
      setRealityMetrics((prev) => [created, ...prev]);
      if (activeDecision) {
        const [wc, sc, notifs, lessons] = await Promise.all([
          KairosAPI.getWhatChanged(activeDecision.id),
          KairosAPI.getDecisionScorecard(activeDecision.id),
          KairosAPI.getNotifications(),
          KairosAPI.getInstitutionalLessons(activeDecision.id),
        ]);
        setWhatChanged(wc);
        setScorecard(sc);
        setNotifications(notifs);
        setInstitutionalLessons(lessons);
      }
    } catch (err) {
      notifyError(err);
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    if (workspace.isAuthenticated) {
      await KairosAPI.markNotificationRead(id).catch(() => {});
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (workspace.isAuthenticated) {
      await KairosAPI.markAllNotificationsRead().catch(() => {});
    }
  };

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-[#111315] flex flex-col items-center justify-center space-y-4 select-none">
        <div className="w-10 h-10 rounded bg-[#c0a477]/15 border border-[#c0a477]/40 flex items-center justify-center animate-pulse">
          <span className="mono text-[#c0a477] font-bold text-sm">K//</span>
        </div>
        <div className="mono text-xs text-[#c0a477] tracking-widest uppercase">
          INITIALIZING KAIROS DECISION OS v1.0...
        </div>
      </div>
    );
  }

  const unreadAttentionCount = notifications.filter((n) => !n.isRead).length;
  const activeSimRuns = activeDecision
    ? savedSimulations.filter((s) => s.decisionId === activeDecision.id)
    : savedSimulations;

  return (
    <div className="min-h-screen bg-[#111315] text-[#e7e2d9] flex overflow-hidden">
      <NavigationSidebar
        currentView={currentView}
        onSelectView={setCurrentView}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
        activeAttentionCount={unreadAttentionCount}
        isDemoMode={workspace.isDemoMode}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <ExecutiveHeader
          workspace={workspace}
          decisions={decisions}
          activeDecision={activeDecision}
          notifications={notifications}
          onSelectDecision={handleSelectDecision}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onSelectView={setCurrentView}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSwitchWorkspace={handleSwitchWorkspace}
          onCreateWorkspace={handleCreateWorkspace}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onOpenOnboarding={() => setIsOnboardingOpen(true)}
          onOpenMobileMenu={() => setIsMobileNavOpen(true)}
        />

        {/* Demo Mode or Alert Banner */}
        {workspace.isDemoMode && !statusBanner && (
          <div className="shrink-0 bg-[#202326] border-b border-[#c0a477]/30 px-4 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start sm:items-center space-x-2 text-[#e7e2d9] min-w-0">
              <span className="mono text-[10px] px-1.5 py-0.5 rounded bg-[#c0a477]/20 text-[#c0a477] font-semibold shrink-0">
                DEMO SANDBOX
              </span>
              <span className="text-[#777e80] leading-snug">
                Interactive Demo Sandbox — formulate decisions, switch industries & regions, and convene the 7-Agent Council live. Sign in with Google to save workspaces, uploads, and board votes in PostgreSQL.
              </span>
            </div>
            <button
              onClick={handleSignIn}
              className="flex items-center justify-center space-x-1 px-2.5 py-1 rounded bg-[#c0a477] text-[#111315] font-semibold text-[11px] shrink-0 self-start sm:self-auto"
            >
              <LogIn className="w-3 h-3" />
              <span>Sign In with Google</span>
            </button>
          </div>
        )}

        {statusBanner && (
          <div
            className={`shrink-0 px-6 py-2.5 border-b flex items-center justify-between text-xs ${
              statusBanner.type === 'error'
                ? 'bg-[#c85a5a]/15 border-[#c85a5a]/40 text-[#e7e2d9]'
                : 'bg-[#c0a477]/15 border-[#c0a477]/40 text-[#e7e2d9]'
            }`}
          >
            <div className="flex items-center space-x-2">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  statusBanner.type === 'error' ? 'text-[#c85a5a]' : 'text-[#c0a477]'
                }`}
              />
              <span>{statusBanner.message}</span>
            </div>
            <button
              onClick={() => setStatusBanner(null)}
              className="text-[#777e80] hover:text-[#e7e2d9] p-1"
              aria-label="Dismiss alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <main ref={mainRef} className="flex-1 overflow-y-auto bg-terminal-grid">
          {currentView === 'command_centre' && (
            <CommandCentreView
              decisions={decisions}
              activeDecision={activeDecision}
              evidence={evidence}
              contradictions={contradictions}
              councilRun={councilRun}
              tasks={tasks}
              realityMetrics={realityMetrics}
              whatChanged={whatChanged}
              scorecard={scorecard}
              onSelectDecision={handleSelectDecision}
              onNavigate={setCurrentView}
              onOpenCreateModal={() => setIsCreateModalOpen(true)}
            />
          )}

          {currentView === 'decision_lab' && (
            <DecisionLabView
              decision={activeDecision}
              allDecisions={decisions}
              councilRun={councilRun}
              evidence={evidence.filter((e) => e.associatedDecisionId === activeDecision?.id)}
              contradictions={contradictions.filter((c) => c.decisionId === activeDecision?.id)}
              simulationRuns={activeSimRuns}
              dependencyAlerts={dependencyImpactLog}
              approvals={approvals}
              versions={decisionVersions}
              auditEvents={auditEvents}
              scorecard={scorecard}
              whatChanged={whatChanged}
              tasks={tasks.filter((t) => t.decisionId === activeDecision?.id)}
              realityMetrics={realityMetrics.filter((r) => r.decisionId === activeDecision?.id)}
              institutionalLessons={institutionalLessons}
              isAuthenticated={workspace.isAuthenticated}
              onUpdateDecision={handleUpdateDecision}
              onRequestApproval={handleRequestApproval}
              onSubmitApproval={handleSubmitApproval}
              onNavigate={setCurrentView}
              onOpenCreateModal={() => setIsCreateModalOpen(true)}
            />
          )}

          {currentView === 'intelligence_network' && (
            <IntelligenceNetworkView
              entities={graphData.entities}
              relationships={graphData.relationships}
              activeDecisionId={activeDecision?.id || null}
              isAuthenticated={workspace.isAuthenticated}
              onAddEntity={handleAddGraphEntity}
              onAddRelationship={handleAddGraphRelationship}
              onNavigateToDecision={(id) => {
                const dec = decisions.find((d) => d.id === id) || activeDecision || decisions[0];
                if (dec) handleSelectDecision(dec);
                setCurrentView('decision_lab');
              }}
            />
          )}

          {currentView === 'agent_council' && (
            <AgentCouncilView
              decision={activeDecision}
              councilRun={councilRun}
              onExecuteCouncil={handleExecuteCouncil}
            />
          )}

          {currentView === 'simulation_chamber' && (
            <SimulationChamberView
              decision={activeDecision}
              initialParams={
                bridgedSimParams ||
                deriveSimulationParamsForDecision(activeDecision, activeSimRuns, INITIAL_SIM_PARAMS)
              }
              savedRuns={activeSimRuns}
              isAuthenticated={workspace.isAuthenticated}
              onSaveSimulation={handleSaveSimulation}
            />
          )}

          {currentView === 'dependency_engine' && (
            <DependencyEngineView
              decision={activeDecision}
              initialNetwork={dependencyNetwork || undefined}
              initialImpactLog={dependencyImpactLog}
              initialIntegrity={dependencyIntegrity || undefined}
              isAuthenticated={workspace.isAuthenticated}
              onExportToSimulation={handleExportDependencyToSimulation}
            />
          )}

          {currentView === 'execution_room' && (
            <ExecutionRoomView
              decision={activeDecision}
              tasks={tasks}
              onAddTask={handleAddTask}
              onGenerateFromCouncil={handleGenerateTasksFromCouncil}
              onUpdateTask={handleUpdateTask}
            />
          )}

          {currentView === 'reality_monitor' && (
            <RealityMonitorView
              decision={activeDecision}
              realityMetrics={realityMetrics}
              institutionalLessons={institutionalLessons}
              onAddRealityObservation={handleAddRealityObservation}
            />
          )}

          {currentView === 'research_library' && (
            <ResearchLibraryView
              decision={activeDecision}
              evidence={evidence}
              documents={evidenceDocuments}
              contradictions={contradictions}
              isAuthenticated={workspace.isAuthenticated}
              onAddEvidence={handleAddEvidence}
              onExtractFromText={handleExtractFromText}
              onUploadDocument={handleUploadEvidenceFile}
              onDeleteDocument={handleDeleteEvidenceDocument}
              onVerifyEvidence={handleVerifyEvidence}
              onUpdateDependencies={handleUpdateEvidenceDependencies}
              onScanContradictions={handleScanContradictions}
              onResolveContradiction={handleResolveContradiction}
            />
          )}

          {currentView === 'decision_archive' && (
            <DecisionArchiveView
              decisions={decisions}
              evidence={evidence}
              contradictions={contradictions}
              councilRun={councilRun}
              simulationRuns={savedSimulations}
              tasks={tasks}
              realityMetrics={realityMetrics}
              onSelectDecision={handleSelectDecision}
              onNavigateToDecisionLab={() => setCurrentView('decision_lab')}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView
              workspace={workspace}
              initialSettings={settings}
              onSettingsUpdated={(updated) => setSettings(updated)}
              onSwitchWorkspace={handleSwitchWorkspace}
              onSignIn={handleSignIn}
              onOpenOnboarding={() => setIsOnboardingOpen(true)}
            />
          )}
        </main>
      </div>

      <CreateDecisionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreateDecision={handleCreateDecision}
      />

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        isAuthenticated={workspace.isAuthenticated}
        onClose={() => setIsCommandPaletteOpen(false)}
        decisions={decisions}
        evidence={evidence}
        evidenceDocuments={evidenceDocuments}
        tasks={tasks}
        graphEntities={graphData.entities}
        simulationRuns={savedSimulations}
        realityMetrics={realityMetrics}
        councilRun={councilRun}
        onSelectDecision={handleSelectDecision}
        onSelectView={setCurrentView}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        isDemoMode={workspace.isDemoMode}
        onClose={() => setIsOnboardingOpen(false)}
        onSignIn={handleSignIn}
      />

      {pendingMaterialEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#111315] border border-[#c85a5a]/60 rounded-lg w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-2 text-[#c85a5a]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-sm font-bold uppercase mono">Post-Approval Material Revision Warning</h2>
            </div>
            <p className="text-xs text-[#e7e2d9] leading-relaxed">
              This decision is already approved or in execution. Saving changes to{' '}
              <span className="mono text-[#c0a477] font-semibold">
                {pendingMaterialEdit.materialFields.join(', ')}
              </span>{' '}
              will mark prior board approvals as <span className="mono text-[#c85a5a]">SUPERSEDED</span> and require re-ratification.
            </p>
            {pendingMaterialEdit.impactedAreas.length > 0 && (
              <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-1 text-[11px]">
                <div className="mono text-[10px] uppercase text-[#c0a477]">Downstream Impacted Artifacts</div>
                <ul className="space-y-0.5 text-[#777e80]">
                  {pendingMaterialEdit.impactedAreas.map((area, idx) => (
                    <li key={idx}>• {area}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingMaterialEdit(null)}
                className="px-3.5 py-2 rounded bg-[#202326] border border-[#e7e2d9]/15 text-xs text-[#777e80] hover:text-[#e7e2d9]"
              >
                Cancel Edit
              </button>
              <button
                type="button"
                onClick={async () => {
                  const pending = pendingMaterialEdit;
                  setPendingMaterialEdit(null);
                  try {
                    await applyDecisionUpdate(pending.id, {
                      ...pending.updates,
                      confirmMaterialEdit: true,
                    });
                  } catch (err) {
                    notifyError(err);
                  }
                }}
                className="px-4 py-2 rounded bg-[#c85a5a] hover:bg-[#dc6b6b] text-[#111315] font-semibold text-xs"
              >
                Confirm Revision & Supersede Approvals
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
