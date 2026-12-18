/**
 * KAIROS v1.0 // Decision Lab Workspace
 * Lifecycle State Machine, 7-Dimension Readiness Scorecard, Comparison, Real Simulations, Multi-Vote Approvals, Versions & PDF/JSON/CSV Export
 */

import React, { useState } from 'react';
import {
  Layers,
  ShieldAlert,
  Users,
  Cpu,
  CheckCircle2,
  GitPullRequest,
  CheckSquare,
  Compass,
  FileText,
  History,
  ArrowRight,
  Stamp,
  Download,
  GitCompare,
  AlertTriangle,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import type {
  ApprovalRecord,
  AuditEventRecord,
  CouncilRun,
  Decision,
  DecisionStatus,
  DecisionVersionRecord,
  DependencyImpactAlert,
  EvidenceContradiction,
  EvidenceItem,
  ExecutionTask,
  InstitutionalLesson,
  RealityMetricTracking,
  SavedSimulationRun,
  ScorecardResult,
  WhatChangedAlert,
} from '../../types/kairos';
import type { NavViewId } from '../NavigationSidebar';
import { canTransitionDecisionStatus, LIFECYCLE_ORDER } from '../../utils/lifecycle';
import { exportDecisionCsv, exportDecisionJson, exportDecisionPdf } from '../../utils/reportExport';
import { KairosAPI } from '../../services/api';

type EnrichedVersionRecord = DecisionVersionRecord & {
  impactedArtifacts?: { type: string; id: string; title: string; reason: string }[];
  reSimulationRecommended?: boolean;
};

interface DecisionLabViewProps {
  decision: Decision | null;
  allDecisions: Decision[];
  councilRun: CouncilRun | null;
  evidence: EvidenceItem[];
  contradictions?: EvidenceContradiction[];
  simulationRuns: SavedSimulationRun[];
  dependencyAlerts?: DependencyImpactAlert[];
  approvals: ApprovalRecord[];
  versions: EnrichedVersionRecord[];
  auditEvents: AuditEventRecord[];
  scorecard: ScorecardResult | null;
  whatChanged: WhatChangedAlert[];
  tasks: ExecutionTask[];
  realityMetrics: RealityMetricTracking[];
  institutionalLessons?: InstitutionalLesson[];
  isAuthenticated: boolean;
  onUpdateDecision: (id: string, updates: Partial<Decision> & { changeSummary?: string }) => Promise<void>;
  onRequestApproval?: (decisionId: string, executiveMemo?: string) => Promise<void>;
  onSubmitApproval: (payload: {
    decisionId: string;
    approverName: string;
    approverTitle: string;
    vote?: 'approve' | 'approve_with_conditions' | 'reject' | 'defer';
    conditionsImposed: string[];
    executiveMemo: string;
  }) => Promise<void>;
  onNavigate: (view: NavViewId) => void;
  onOpenCreateModal: () => void;
}

export const DecisionLabView: React.FC<DecisionLabViewProps> = ({
  decision,
  allDecisions,
  councilRun,
  evidence,
  contradictions = [],
  simulationRuns,
  dependencyAlerts = [],
  approvals,
  versions,
  auditEvents,
  scorecard,
  whatChanged,
  tasks,
  realityMetrics,
  institutionalLessons = [],
  isAuthenticated,
  onUpdateDecision,
  onRequestApproval,
  onSubmitApproval,
  onNavigate,
  onOpenCreateModal,
}) => {
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'evidence'
    | 'agents'
    | 'simulations'
    | 'recommendations'
    | 'approvals'
    | 'execution'
    | 'reality'
    | 'audit'
  >('overview');

  const [approverName, setApproverName] = useState<string>('Executive Reviewer');
  const [approverTitle, setApproverTitle] = useState<string>('Board Committee Member');
  const [voteChoice, setVoteChoice] = useState<'approve' | 'approve_with_conditions' | 'reject' | 'defer'>(
    'approve_with_conditions'
  );
  const [approvalConditions, setApprovalConditions] = useState<string>(
    '1. Enforce milestone-gated capital release.\n2. Quarterly reality variance calibration with Arbiter.'
  );
  const [approvalMemo, setApprovalMemo] = useState<string>(
    'Authorization conditioned on strict boundary compliance and milestone verification.'
  );
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [isRequestingApproval, setIsRequestingApproval] = useState<boolean>(false);
  const [isEditingSpec, setIsEditingSpec] = useState<boolean>(false);
  const [editCapital, setEditCapital] = useState<number>(decision?.capitalAllocation || 0);
  const [editHorizon, setEditHorizon] = useState<number>(decision?.timeHorizonMonths || 24);
  const [editRisk, setEditRisk] = useState<Decision['riskTolerance']>(decision?.riskTolerance || 'calculated');
  const [editObjective, setEditObjective] = useState<string>(decision?.strategicObjective || '');
  const [editSummary, setEditSummary] = useState<string>('');
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareResults, setCompareResults] = useState<Awaited<ReturnType<typeof KairosAPI.compareDecisions>> | null>(null);

  if (!decision) {
    return (
      <div className="p-12 text-center max-w-xl mx-auto space-y-4">
        <Layers className="w-12 h-12 text-[#c0a477] mx-auto opacity-70" />
        <h2 className="text-lg font-semibold text-[#e7e2d9]">No Strategic Decision Selected</h2>
        <p className="text-xs text-[#777e80]">
          Select an active strategic decision from the portfolio or initialize a new decision architecture.
        </p>
        <button
          onClick={onOpenCreateModal}
          className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs tracking-wider"
        >
          CREATE NEW DECISION
        </button>
      </div>
    );
  }

  const latestSimulation = simulationRuns[0] || null;
  const activeApprovalRecord = approvals.find((a) => a.status !== 'superseded') || approvals[0] || null;
  const supersededApprovals = approvals.filter((a) => a.status === 'superseded');
  const openContradictionsCount = contradictions.filter((c) => c.resolutionStatus === 'unresolved').length;
  const isRatified = ['approved', 'in_execution', 'monitored'].includes(decision.status);

  const openSpecEditor = () => {
    setEditCapital(decision.capitalAllocation);
    setEditHorizon(decision.timeHorizonMonths);
    setEditRisk(decision.riskTolerance);
    setEditObjective(decision.strategicObjective);
    setEditSummary('');
    setIsEditingSpec(true);
  };

  const handleSaveSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateDecision(decision.id, {
      capitalAllocation: editCapital,
      timeHorizonMonths: editHorizon,
      riskTolerance: editRisk,
      strategicObjective: editObjective,
      changeSummary: editSummary.trim() || 'Decision architecture parameters revised',
    });
    setIsEditingSpec(false);
  };

  const handleLifecycleTransition = async (target: DecisionStatus) => {
    await onUpdateDecision(decision.id, {
      status: target,
      changeSummary: `Lifecycle state transitioned from ${decision.status} to ${target}`,
    });
  };

  const handleRequestRatification = async () => {
    if (!onRequestApproval) return;
    setIsRequestingApproval(true);
    try {
      await onRequestApproval(
        decision.id,
        `Board ratification packet submitted for ${decision.code} v${decision.version}.0 (Readiness ${scorecard?.overallScore ?? 'N/A'}/100).`
      );
    } finally {
      setIsRequestingApproval(false);
    }
  };

  const handleApprovalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsApproving(true);
    try {
      const conditionsList = approvalConditions
        .split('\n')
        .map((s) => s.replace(/^\d+\.\s*/, '').trim())
        .filter(Boolean);

      await onSubmitApproval({
        decisionId: decision.id,
        approverName,
        approverTitle,
        vote: voteChoice,
        conditionsImposed: conditionsList,
        executiveMemo: approvalMemo,
      });
    } finally {
      setIsApproving(false);
    }
  };

  const handleRunComparison = async () => {
    const ids = compareIds.length >= 2 ? compareIds : allDecisions.slice(0, 2).map((d) => d.id);
    if (ids.length < 2) return;
    if (isAuthenticated) {
      const res = await KairosAPI.compareDecisions(ids);
      setCompareResults(res);
    } else {
      const localRes = ids
        .map((id) => allDecisions.find((d) => d.id === id))
        .filter((d): d is Decision => Boolean(d))
        .map((dec) => {
          const decSim = dec.id === decision.id ? latestSimulation : null;
          const sc = KairosAPI.computeLocalScorecard({
            decision: dec,
            evidence: dec.id === decision.id ? evidence : [],
            contradictions: dec.id === decision.id ? contradictions : [],
            councilRun: dec.id === decision.id ? councilRun : null,
            simulationRuns: dec.id === decision.id ? simulationRuns : [],
            tasks: dec.id === decision.id ? tasks : [],
            realityMetrics: dec.id === decision.id ? realityMetrics : [],
          });
          return {
            decision: dec,
            scorecard: sc,
            latestSimulation: decSim,
            expectedNPV: decSim?.output.expectedNPV ?? null,
            p10NPV: decSim?.output.p10NPV ?? null,
            p50NPV: decSim?.output.p50NPV ?? null,
            p90NPV: decSim?.output.p90NPV ?? null,
            probabilityOfProfitability: decSim?.output.probabilityOfProfitability ?? null,
            expectedIRR: decSim?.output.expectedIRR ?? null,
            breakEvenMonth: decSim?.output.breakEvenMonth ?? null,
            councilVerdict: dec.id === decision.id ? councilRun?.verdict || 'Pending' : 'Pending',
            consensusScore: dec.id === decision.id ? councilRun?.consensusScore || 0 : 0,
            evidenceCount: dec.id === decision.id ? evidence.length : 0,
            openContradictions: dec.id === decision.id ? openContradictionsCount : 0,
            hardConstraintsCount: dec.constraints.filter((c) => c.isHardConstraint).length,
            openBlockersCount: dec.id === decision.id ? tasks.filter((t) => t.stage === 'blocked' || t.blockers.length > 0).length : 0,
            distinguishingAssumptions:
              dec.id === decision.id
                ? evidence.filter((e) => e.epistemicType === 'ASSUMPTION').slice(0, 2).map((e) => e.title)
                : [],
            tradeOffAssessment: `Balances ${sc.readinessBand} (${sc.overallScore}/100) with ${dec.riskTolerance} risk tolerance.`,
          };
        });
      setCompareResults(localRes);
    }
  };

  const exportBundle = {
    decision,
    scorecard,
    evidence,
    contradictions,
    councilRun,
    simulationRuns,
    dependencyAlerts,
    approvals,
    tasks,
    realityMetrics,
    institutionalLessons,
    versions,
    auditEvents,
  };

  const tabs = [
    { id: 'overview', label: '1. Overview & Scorecard', icon: FileText },
    { id: 'evidence', label: `2. Evidence (${evidence.length})`, icon: ShieldAlert },
    { id: 'agents', label: '3. Agent Council', icon: Users },
    { id: 'simulations', label: `4. Simulations (${simulationRuns.length})`, icon: Cpu },
    { id: 'recommendations', label: '5. Verdict', icon: GitPullRequest },
    { id: 'approvals', label: `6. Governance (${activeApprovalRecord?.votes?.length || 0})`, icon: Stamp },
    { id: 'execution', label: `7. Execution (${tasks.length})`, icon: CheckSquare },
    { id: 'reality', label: `8. Reality (${realityMetrics.length})`, icon: Compass },
    { id: 'audit', label: `9. Versions & Exports`, icon: History },
  ];

  const allowedNextStatuses = LIFECYCLE_ORDER.filter(
    (s) => s !== decision.status && canTransitionDecisionStatus(decision.status, s).allowed
  );

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Decision Header + Lifecycle Bar */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
                {decision.code}
              </span>
              <span className="mono text-xs text-[#777e80]">{decision.organization}</span>
              <span className="mono text-xs text-[#777e80]">|</span>
              <span className="mono text-xs text-[#777e80]">{decision.geographicScope}</span>
              <span className="mono text-xs text-[#777e80]">|</span>
              <span className="mono text-xs text-[#667f72]">VER: v{decision.version}.0</span>
              <span
                className={`mono text-[10px] px-2 py-0.5 rounded border uppercase font-semibold ${
                  isRatified
                    ? 'bg-[#667f72]/15 text-[#667f72] border-[#667f72]/35'
                    : 'bg-[#c0a477]/15 text-[#c0a477] border-[#c0a477]/35'
                }`}
              >
                {isRatified ? 'RATIFIED' : 'PENDING HUMAN RATIFICATION'}
              </span>
              {scorecard && (
                <span className="mono text-[11px] px-2 py-0.5 rounded bg-[#111315] border border-[#c0a477]/30 text-[#c0a477]">
                  READINESS: {scorecard.overallScore}/100 ({scorecard.readinessBand})
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">{decision.title}</h1>
            <p className="text-xs text-[#777e80] leading-relaxed max-w-4xl">{decision.problemStatement}</p>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            {isAuthenticated && (
              <button
                onClick={openSpecEditor}
                className="px-3 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/15 text-xs text-[#e7e2d9]"
              >
                Edit Spec
              </button>
            )}
            {allDecisions.length >= 2 && (
              <button
                onClick={() => {
                  setCompareIds(allDecisions.slice(0, 2).map((d) => d.id));
                  setShowCompareModal(true);
                }}
                className="px-3 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/15 text-xs text-[#c0a477] flex items-center space-x-1.5"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>Compare</span>
              </button>
            )}

            <div className="text-right">
              <div className="text-[10px] mono uppercase text-[#777e80]">Capital</div>
              <div className="text-base font-bold mono text-[#c0a477]">
                ${(decision.capitalAllocation / 1000000).toFixed(2)}M
              </div>
              <div className="text-[10px] mono text-[#777e80]">{decision.timeHorizonMonths} Mo</div>
            </div>
          </div>
        </div>

        {/* Lifecycle State Machine Bar */}
        <div className="pt-3 border-t border-[#e7e2d9]/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-1.5">
            {LIFECYCLE_ORDER.map((stage, idx) => {
              const isCurrent = decision.status === stage;
              const currentIdx = LIFECYCLE_ORDER.indexOf(decision.status);
              const isPast = idx < currentIdx;
              return (
                <span
                  key={stage}
                  className={`mono text-[10px] px-2 py-0.5 rounded uppercase border ${
                    isCurrent
                      ? 'bg-[#c0a477] text-[#111315] border-[#c0a477] font-bold'
                      : isPast
                      ? 'bg-[#667f72]/20 text-[#667f72] border-[#667f72]/30'
                      : 'bg-[#111315] text-[#777e80] border-[#e7e2d9]/10'
                  }`}
                >
                  {stage.replace('_', ' ')}
                </span>
              );
            })}
          </div>

          {allowedNextStatuses.length > 0 && (
            <div className="flex items-center space-x-2">
              <span className="mono text-[10px] text-[#777e80] uppercase">Transition:</span>
              {allowedNextStatuses.slice(0, 3).map((target) => (
                <button
                  key={target}
                  onClick={() => handleLifecycleTransition(target)}
                  className="mono text-[10px] px-2.5 py-1 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/40 text-[#c0a477] uppercase transition-colors"
                >
                  → {target.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section Tabs */}
        <div className="flex items-center space-x-1 overflow-x-auto pt-2 border-t border-[#e7e2d9]/10 text-xs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-3 py-1.5 rounded flex items-center space-x-1.5 transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-[#111315] text-[#c0a477] font-semibold border-b-2 border-[#c0a477]'
                    : 'text-[#777e80] hover:text-[#e7e2d9] hover:bg-[#292d30]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Specification Revision Form */}
      {isEditingSpec && (
        <form onSubmit={handleSaveSpec} className="p-5 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
            <span className="mono text-xs uppercase text-[#c0a477] font-semibold">
              REVISE DECISION SPECIFICATION // {decision.code} v{decision.version}.0
            </span>
            <button type="button" onClick={() => setIsEditingSpec(false)} className="text-xs text-[#777e80]">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Capital Allocation ($)</label>
              <input
                type="number"
                value={editCapital}
                onChange={(e) => setEditCapital(Number(e.target.value))}
                className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 mono text-[#c0a477]"
              />
            </div>
            <div>
              <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Horizon (Months)</label>
              <input
                type="number"
                value={editHorizon}
                onChange={(e) => setEditHorizon(Number(e.target.value))}
                className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 mono text-[#e7e2d9]"
              />
            </div>
            <div>
              <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Risk Tolerance</label>
              <select
                value={editRisk}
                onChange={(e) => setEditRisk(e.target.value as Decision['riskTolerance'])}
                className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-[#e7e2d9]"
              >
                <option value="conservative">Conservative</option>
                <option value="moderate">Moderate</option>
                <option value="calculated">Calculated</option>
                <option value="aggressive">Aggressive</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Strategic Mandate</label>
              <input
                type="text"
                value={editObjective}
                onChange={(e) => setEditObjective(e.target.value)}
                className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-[#e7e2d9]"
              />
            </div>
            <div>
              <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Revision Change Summary</label>
              <input
                type="text"
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                placeholder="Reason for specification update..."
                className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-[#e7e2d9]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs">
              Save New Version
            </button>
          </div>
        </form>
      )}

      {/* Tab 1: Overview, Scorecard & What-Changed Alerts */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Quantitative Financial Snapshot (Backed Strictly by Persisted Simulation) */}
          <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="mono text-[10px] uppercase text-[#c0a477]">
                QUANTITATIVE SIMULATION SNAPSHOT // {latestSimulation ? latestSimulation.scenarioName.toUpperCase() : 'UNMODELED'}
              </div>
              {latestSimulation ? (
                <div className="flex flex-wrap items-center gap-4 text-xs mono pt-1">
                  <span className={latestSimulation.output.expectedNPV >= 0 ? 'text-[#667f72] font-bold' : 'text-[#c85a5a] font-bold'}>
                    NPV: ${(latestSimulation.output.expectedNPV / 1_000_000).toFixed(2)}M
                  </span>
                  <span className="text-[#777e80]">
                    P10/P90: ${(latestSimulation.output.p10NPV / 1_000_000).toFixed(2)}M / ${(latestSimulation.output.p90NPV / 1_000_000).toFixed(2)}M
                  </span>
                  <span className="text-[#c0a477]">IRR: {latestSimulation.output.expectedIRR}%</span>
                  <span className="text-[#e7e2d9]">
                    Break-Even: {latestSimulation.output.breakEvenMonth > 0 ? `M${latestSimulation.output.breakEvenMonth}` : 'Beyond'}
                  </span>
                  <span className="text-[#667f72]">Prob &gt; 0: {latestSimulation.output.probabilityOfProfitability}%</span>
                </div>
              ) : (
                <p className="text-xs text-[#777e80]">
                  No quantitative simulation persisted for {decision.code}. Launch Simulation Chamber to compute NPV, IRR, and P10/P90 bounds.
                </p>
              )}
            </div>
            <button
              onClick={() => onNavigate('simulation_chamber')}
              className="px-3.5 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/35 text-xs text-[#c0a477] shrink-0"
            >
              {latestSimulation ? 'Open Simulation Chamber →' : 'Run Quantitative Model →'}
            </button>
          </div>

          {/* 7-Dimension Decision Intelligence Scorecard */}
          {scorecard && (
            <div className="p-6 rounded bg-[#202326] border border-[#c0a477]/30 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e7e2d9]/10">
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#c0a477]">
                    DECISION INTELLIGENCE READINESS SCORECARD
                  </h3>
                  <p className="text-[11px] text-[#777e80]">
                    Weighted quantitative assessment across evidence depth, verification, contradiction resolution, council consensus, and reality calibration.
                  </p>
                </div>
                <div className="text-right mono">
                  <span className="text-2xl font-bold text-[#c0a477]">{scorecard.overallScore}</span>
                  <span className="text-xs text-[#777e80]"> / 100 • {scorecard.readinessBand}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {scorecard.dimensions.map((dim) => (
                  <div key={dim.key} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-1">
                      <span className="font-semibold text-[#e7e2d9]">{dim.label}</span>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        {dim.requiresHumanReview && (
                          <span className="mono text-[9px] px-1 py-0.5 rounded bg-[#c85a5a]/20 text-[#c85a5a]">REVIEW</span>
                        )}
                        <span
                          className={`mono font-bold ${
                            dim.score >= 75
                              ? 'text-[#667f72]'
                              : dim.score >= 50
                              ? 'text-[#c0a477]'
                              : 'text-[#c85a5a]'
                          }`}
                        >
                          {dim.score}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-[#202326] rounded overflow-hidden">
                      <div
                        style={{ width: `${dim.score}%` }}
                        className={`h-full rounded ${
                          dim.score >= 75 ? 'bg-[#667f72]' : dim.score >= 50 ? 'bg-[#c0a477]' : 'bg-[#c85a5a]'
                        }`}
                      />
                    </div>
                    <div className="text-[10px] text-[#777e80] leading-snug">{dim.rationale}</div>
                    {dim.missingInformation && dim.missingInformation.length > 0 && (
                      <div className="text-[10px] text-[#c0a477] leading-snug pt-0.5">
                        Gap: {dim.missingInformation[0]}
                      </div>
                    )}
                    {dim.unresolvedRisks && dim.unresolvedRisks.length > 0 && (
                      <div className="text-[10px] text-[#c85a5a] leading-snug">
                        Risk: {dim.unresolvedRisks[0]}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {scorecard.topGaps.length > 0 && (
                <div className="p-3 rounded bg-[#111315] border-l-2 border-[#c0a477] text-xs space-y-1">
                  <span className="mono text-[10px] uppercase text-[#c0a477] font-semibold">Priority Readiness Gaps</span>
                  <ul className="space-y-0.5 text-[#e7e2d9]/85">
                    {scorecard.topGaps.map((gap, i) => (
                      <li key={i}>• {gap}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* What-Changed Intelligence Strip */}
          {whatChanged.length > 0 && (
            <div className="p-5 rounded bg-[#202326] border border-[#c85a5a]/30 space-y-3">
              <div className="flex items-center space-x-2 text-xs font-mono uppercase text-[#c85a5a]">
                <AlertTriangle className="w-4 h-4" />
                <span>WHAT CHANGED SINCE LAST REVIEW ({whatChanged.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {whatChanged.map((w) => (
                  <div key={w.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#e7e2d9]">{w.title}</span>
                      <span className="mono text-[10px] uppercase text-[#c0a477] shrink-0">{w.category}</span>
                    </div>
                    <p className="text-[11px] text-[#777e80]">{w.detail}</p>
                    {w.financialImplication && (
                      <div className="text-[10px] text-[#e7e2d9]/85">Implication: {w.financialImplication}</div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="text-[10px] mono text-[#667f72]">Action: {w.recommendedAction}</span>
                      {w.reSimulationRecommended && (
                        <span className="mono text-[9px] px-1.5 py-0.5 rounded bg-[#c0a477]/15 text-[#c0a477] uppercase">
                          Re-Sim Recommended
                        </span>
                      )}
                      {w.humanReviewRequired && (
                        <span className="mono text-[9px] px-1.5 py-0.5 rounded bg-[#c85a5a]/15 text-[#c85a5a] uppercase">
                          Human Review Required
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  STRATEGIC OBJECTIVES & TARGET METRICS
                </h3>
                <span className="mono text-[10px] text-[#c0a477]">{decision.objectives.length} TARGETS</span>
              </div>
              <div className="space-y-2">
                {decision.objectives.map((obj) => (
                  <div key={obj.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5 flex items-center justify-between">
                    <div>
                      <span className="text-xs font-medium text-[#e7e2d9]">{obj.metric}</span>
                      <div className="text-[11px] mono text-[#c0a477] font-semibold mt-0.5">
                        Target: {obj.targetValue}
                      </div>
                    </div>
                    <span className="mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#202326] text-[#777e80]">
                      {obj.priority}
                    </span>
                  </div>
                ))}
              </div>
              {decision.strategicObjective && (
                <div className="pt-2">
                  <span className="text-[10px] mono uppercase text-[#777e80] block mb-1">Mandate Statement</span>
                  <p className="text-xs text-[#e7e2d9] italic bg-[#111315] p-3 rounded border border-[#e7e2d9]/5">
                    "{decision.strategicObjective}"
                  </p>
                </div>
              )}
            </div>

            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  OPERATIONAL BOUNDARY CONSTRAINTS
                </h3>
                <span className="mono text-[10px] text-[#c85a5a]">{decision.constraints.length} BOUNDARIES</span>
              </div>
              <div className="space-y-2">
                {decision.constraints.map((c) => (
                  <div key={c.id} className="p-3 rounded bg-[#111315] border-l-2 border-[#c85a5a] space-y-0.5">
                    <div className="flex items-center space-x-2">
                      <span className="mono text-[10px] uppercase text-[#777e80] bg-[#202326] px-1.5 py-0.5 rounded">
                        {c.type}
                      </span>
                      {c.isHardConstraint && (
                        <span className="mono text-[10px] text-[#c85a5a] font-semibold">HARD CONSTRAINT</span>
                      )}
                    </div>
                    <div className="text-xs text-[#e7e2d9]">{c.description}</div>
                  </div>
                ))}
              </div>
              <div className="pt-2">
                <span className="text-[10px] mono uppercase text-[#777e80] block mb-2">Success Criteria</span>
                <ul className="space-y-1.5 text-xs text-[#e7e2d9]">
                  {decision.successCriteria.map((crit, idx) => (
                    <li key={idx} className="flex items-center space-x-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#667f72] shrink-0" />
                      <span>{crit}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Evidence */}
      {activeTab === 'evidence' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                EPISTEMIC EVIDENCE REPOSITORY // {decision.code}
              </h3>
              <p className="text-[11px] text-[#777e80]">
                Linked claims verified with multi-factor confidence scoring and freshness checks.
              </p>
            </div>
            <button
              onClick={() => onNavigate('research_library')}
              className="px-3 py-1.5 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-xs text-[#c0a477] flex items-center space-x-1.5"
            >
              <span>Open Research Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {evidence.length === 0 ? (
            <div className="p-8 text-center rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs text-[#777e80]">
              No evidence linked yet. Upload a document or extract claims in Research Library.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {evidence.map((item) => (
                <div key={item.id} className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="mono text-[10px] px-2 py-0.5 rounded font-semibold bg-[#111315] text-[#c0a477] border border-[#c0a477]/30">
                      {item.epistemicType}
                    </span>
                    <div className="flex items-center space-x-2 text-[10px] mono text-[#777e80]">
                      <span>CONF: {item.confidenceScore}%</span>
                      <span>•</span>
                      <span className="uppercase">{item.verificationStatus}</span>
                      {item.isStale && <span className="text-[#c85a5a] font-bold">STALE</span>}
                    </div>
                  </div>
                  <div className="text-xs font-semibold text-[#e7e2d9]">{item.title}</div>
                  <div className="text-xs text-[#e7e2d9] bg-[#111315] p-3 rounded border border-[#e7e2d9]/5">
                    "{item.extractedClaim}"
                  </div>
                  <div className="text-[11px] text-[#777e80]">Source: {item.sourceDocument}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Agents */}
      {activeTab === 'agents' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                MULTI-AGENT DELIBERATION FINDINGS
              </h3>
              <p className="text-[11px] text-[#777e80]">
                {councilRun && councilRun.status !== 'idle'
                  ? `Model: ${councilRun.modelUsed} | Source: ${councilRun.sourceMode} | Consensus: ${councilRun.consensusScore}%`
                  : 'Council deliberation not yet executed for this decision.'}
              </p>
            </div>
            <button
              onClick={() => onNavigate('agent_council')}
              className="px-3.5 py-1.5 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
            >
              <span>Open Council Chamber</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {!councilRun || councilRun.findings.length === 0 ? (
            <div className="p-8 text-center rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs text-[#777e80]">
              No agent council findings saved for {decision.code}. Launch Agent Council to run a 7-agent deliberation.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {councilRun.findings.map((f) => (
                <div key={f.agentRole} className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="mono text-[10px] px-2 py-0.5 rounded uppercase font-semibold text-[#c0a477] bg-[#c0a477]/10 border border-[#c0a477]/30">
                      {f.agentName} ({f.agentRole.replace('_', ' ')})
                    </span>
                    <span className="mono text-[10px] text-[#667f72] font-semibold">{f.confidence}% CONF</span>
                  </div>
                  <p className="text-xs text-[#e7e2d9] leading-relaxed">{f.summary}</p>
                  <ul className="space-y-1 text-[11px] text-[#777e80] pt-2 border-t border-[#e7e2d9]/5">
                    {f.reasoningSteps.map((s, i) => (
                      <li key={i}>› {s}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Real Quantitative Simulations (No hardcoded placeholders!) */}
      {activeTab === 'simulations' && (
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                PERSISTED QUANTITATIVE SIMULATIONS // {decision.code}
              </h3>
              <p className="text-[11px] text-[#777e80]">
                {latestSimulation
                  ? `Latest Run: ${latestSimulation.scenarioName} | ${latestSimulation.iterations} correlated Monte Carlo iterations | Seed ${latestSimulation.seed}`
                  : `No saved simulation runs linked to ${decision.code} yet.`}
              </p>
            </div>
            <button
              onClick={() => onNavigate('simulation_chamber')}
              className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
            >
              <span>Open Simulation Chamber</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!latestSimulation ? (
            <div className="p-8 text-center rounded bg-[#111315] border border-[#e7e2d9]/10 text-xs text-[#777e80]">
              Run and save a Monte Carlo simulation in the Simulation Chamber to attach real NPV, IRR, LTV/CAC, and convergence diagnostics to {decision.code}.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5">
                  <div className="text-[10px] mono text-[#777e80] uppercase">Expected NPV</div>
                  <div className={`text-xl font-bold mono mt-1 ${latestSimulation.output.expectedNPV >= 0 ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
                    {latestSimulation.output.expectedNPV >= 0
                      ? `+$${(latestSimulation.output.expectedNPV / 1000000).toFixed(2)}M`
                      : `-$${(Math.abs(latestSimulation.output.expectedNPV) / 1000000).toFixed(2)}M`}
                  </div>
                  <div className="text-[10px] text-[#777e80]">
                    P10: ${(latestSimulation.output.p10NPV / 1000000).toFixed(2)}M | P90: ${(latestSimulation.output.p90NPV / 1000000).toFixed(2)}M
                  </div>
                </div>

                <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5">
                  <div className="text-[10px] mono text-[#777e80] uppercase">Expected IRR</div>
                  <div className="text-xl font-bold mono text-[#c0a477] mt-1">
                    {latestSimulation.output.expectedIRR}%
                  </div>
                  <div className="text-[10px] text-[#777e80]">
                    LTV/CAC: {latestSimulation.output.ltvCacRatio ?? '—'}x
                  </div>
                </div>

                <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5">
                  <div className="text-[10px] mono text-[#777e80] uppercase">Break-Even</div>
                  <div className="text-xl font-bold mono text-[#e7e2d9] mt-1">
                    {latestSimulation.output.breakEvenMonth > 0
                      ? `Month ${latestSimulation.output.breakEvenMonth}`
                      : 'Beyond Horizon'}
                  </div>
                  <div className="text-[10px] text-[#667f72]">
                    Payback: {latestSimulation.output.paybackMonths ?? '—'} mo
                  </div>
                </div>

                <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5">
                  <div className="text-[10px] mono text-[#777e80] uppercase">Profitability Odds</div>
                  <div className="text-xl font-bold mono text-[#667f72] mt-1">
                    {latestSimulation.output.probabilityOfProfitability}%
                  </div>
                  <div className="text-[10px] text-[#777e80]">
                    {latestSimulation.iterations} runs ({latestSimulation.modelVersion})
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto pt-2">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e7e2d9]/10 text-[10px] mono text-[#777e80] uppercase">
                      <th className="py-2">Scenario</th>
                      <th className="py-2">Seed / Iter</th>
                      <th className="py-2">Expected NPV</th>
                      <th className="py-2">IRR</th>
                      <th className="py-2">Prob &gt; 0</th>
                      <th className="py-2">Recorded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e2d9]/5 mono">
                    {simulationRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="py-2 text-[#e7e2d9] font-sans font-medium">{run.scenarioName}</td>
                        <td className="py-2 text-[#777e80]">#{run.seed} / {run.iterations}</td>
                        <td className="py-2 text-[#c0a477]">${(run.output.expectedNPV / 1000000).toFixed(2)}M</td>
                        <td className="py-2 text-[#e7e2d9]">{run.output.expectedIRR}%</td>
                        <td className="py-2 text-[#667f72]">{run.output.probabilityOfProfitability}%</td>
                        <td className="py-2 text-[#777e80]">{run.createdAt.slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 5: Synthesized Verdict */}
      {activeTab === 'recommendations' && (
        <div className="space-y-6">
          <div className="p-6 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
                ARBITER VERDICT: {(councilRun?.verdict || 'PENDING').toUpperCase()}
              </span>
              <span className="mono text-xs text-[#777e80]">Consensus: {councilRun?.consensusScore || 0}%</span>
            </div>
            <p className="text-sm text-[#e7e2d9] leading-relaxed italic">
              "{councilRun?.synthesizedRecommendation || 'Convene the Agent Council to generate a verdict.'}"
            </p>
            {councilRun && councilRun.unresolvedUncertainties.length > 0 && (
              <div className="pt-2 border-t border-[#e7e2d9]/10">
                <span className="mono text-[10px] uppercase text-[#777e80] block mb-2">
                  Unresolved Strategic Uncertainties
                </span>
                <ul className="space-y-1 text-xs text-[#c0a477]">
                  {councilRun.unresolvedUncertainties.map((u, i) => (
                    <li key={i}>! {u}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Board Ratification Packet & Multi-Reviewer Governance Approvals */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          {/* Board Ratification Packet */}
          <div className="p-5 rounded bg-[#202326] border border-[#c0a477]/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mono text-[10px] uppercase px-2 py-0.5 rounded bg-[#c0a477]/15 text-[#c0a477] font-bold">
                  BOARD RATIFICATION PACKET // v{decision.version}.0
                </span>
                <span className="mono text-[10px] uppercase text-[#777e80]">
                  STATUS: {isRatified ? 'RATIFIED' : 'PENDING HUMAN RATIFICATION'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs mono text-[#e7e2d9]">
                <span>Readiness: {scorecard?.overallScore ?? 'N/A'}/100</span>
                <span className={openContradictionsCount > 0 ? 'text-[#c85a5a]' : 'text-[#667f72]'}>
                  Open Conflicts: {openContradictionsCount}
                </span>
                <span>Council: {councilRun?.verdict || 'Advisory Pending'} ({councilRun?.consensusScore ?? 0}%)</span>
                <span>
                  Monte Carlo: {latestSimulation ? `$${(latestSimulation.output.expectedNPV / 1_000_000).toFixed(2)}M NPV` : 'Unmodeled'}
                </span>
              </div>
              <p className="text-[11px] text-[#777e80]">
                Advisory AI verdicts never self-authorize capital release. Formal sign-off binds conditions directly to execution milestones.
              </p>
            </div>
            {isAuthenticated && onRequestApproval && !isRatified && (
              <button
                type="button"
                onClick={handleRequestRatification}
                disabled={isRequestingApproval}
                className="px-4 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477] text-xs font-semibold text-[#c0a477] shrink-0 disabled:opacity-50"
              >
                {isRequestingApproval ? 'Submitting Packet...' : 'Request Board Ratification'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-5">
              <div className="flex items-center space-x-3 pb-3 border-b border-[#e7e2d9]/10">
                <Stamp className="w-5 h-5 text-[#c0a477]" />
                <div>
                  <h2 className="text-sm font-bold text-[#e7e2d9]">Cast Governance Authorization Vote</h2>
                  <p className="text-[11px] text-[#777e80]">
                    Subject to workspace dual-approval quorum and self-approval isolation policies.
                  </p>
                </div>
              </div>

              <form onSubmit={handleApprovalSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono uppercase text-[#777e80]">Signatory Name</label>
                    <input
                      type="text"
                      required
                      value={approverName}
                      onChange={(e) => setApproverName(e.target.value)}
                      className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono uppercase text-[#777e80]">Role / Title</label>
                    <input
                      type="text"
                      required
                      value={approverTitle}
                      onChange={(e) => setApproverTitle(e.target.value)}
                      className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[#777e80]">Governance Vote</label>
                  <select
                    value={voteChoice}
                    onChange={(e) => setVoteChoice(e.target.value as typeof voteChoice)}
                    className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
                  >
                    <option value="approve">Approve Unconditionally</option>
                    <option value="approve_with_conditions">Approve with Binding Conditions</option>
                    <option value="defer">Defer Pending Further Evidence</option>
                    <option value="reject">Reject Proposal</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[#777e80]">Binding Conditions</label>
                  <textarea
                    rows={3}
                    value={approvalConditions}
                    onChange={(e) => setApprovalConditions(e.target.value)}
                    className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs font-mono text-[#e7e2d9] focus:outline-none focus:border-[#c0a477] resize-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[#777e80]">Executive Rationale Memo</label>
                  <textarea
                    rows={2}
                    value={approvalMemo}
                    onChange={(e) => setApprovalMemo(e.target.value)}
                    className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477] resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isApproving}
                  className="w-full py-2.5 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wider transition-colors flex items-center justify-center space-x-2"
                >
                  <Stamp className="w-4 h-4" />
                  <span>{isApproving ? 'RECORDING SIGNATURE...' : 'SUBMIT GOVERNANCE VOTE'}</span>
                </button>
              </form>
            </div>

            {/* Recorded Votes & Quorum Panel */}
            <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  BOARD VOTES & QUORUM LEDGER
                </h3>
                {activeApprovalRecord && (
                  <span
                    className={`mono text-[10px] px-2 py-0.5 rounded uppercase ${
                      activeApprovalRecord.status === 'superseded'
                        ? 'bg-[#c85a5a]/20 text-[#c85a5a]'
                        : 'bg-[#111315] text-[#c0a477]'
                    }`}
                  >
                    {activeApprovalRecord.status} ({activeApprovalRecord.votes?.length || 0}/
                    {activeApprovalRecord.quorumRequired || 1})
                  </span>
                )}
              </div>

              {!activeApprovalRecord ? (
                <div className="p-6 text-center text-xs text-[#777e80] bg-[#111315] rounded">
                  No governance votes recorded yet for {decision.code} v{decision.version}.0.
                </div>
              ) : (
                <div className="space-y-3">
                  {(activeApprovalRecord.votes || []).length === 0 ? (
                    <div className="p-4 text-xs text-[#c0a477] bg-[#111315] rounded border border-[#c0a477]/20">
                      Ratification requested ({activeApprovalRecord.executiveMemo}). Awaiting reviewer signatures.
                    </div>
                  ) : (
                    (activeApprovalRecord.votes || []).map((v, i) => (
                      <div key={i} className="p-3.5 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#e7e2d9]">
                            {v.voterName} ({v.voterRole.toUpperCase()})
                          </span>
                          <span className="mono text-[10px] uppercase px-2 py-0.5 rounded bg-[#c0a477]/15 text-[#c0a477]">
                            {v.vote.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#777e80]">{v.comment}</p>
                        <div className="mono text-[10px] text-[#667f72] truncate">SIG: {v.signature}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {supersededApprovals.length > 0 && (
                <div className="pt-3 border-t border-[#e7e2d9]/10 space-y-2">
                  <div className="mono text-[10px] uppercase text-[#c85a5a]">
                    Superseded Prior Approvals ({supersededApprovals.length})
                  </div>
                  {supersededApprovals.map((sa) => (
                    <div key={sa.id} className="p-2.5 rounded bg-[#111315] border border-[#c85a5a]/25 text-[11px] text-[#777e80]">
                      <span className="mono text-[#c85a5a] mr-2">[SUPERSEDED v{sa.decisionVersion ?? 1}]</span>
                      {sa.approverName}: {sa.executiveMemo}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 7: Execution */}
      {activeTab === 'execution' && (
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
              EXECUTION WORKSTREAMS ({tasks.length})
            </h3>
            <button
              onClick={() => onNavigate('execution_room')}
              className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
            >
              <span>Open Execution Room</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {tasks.map((task) => (
              <div key={task.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-[#e7e2d9]">{task.title}</div>
                  <div className="text-[11px] text-[#777e80]">Owner: {task.owner} | Due: {task.deadline}</div>
                </div>
                <span className="mono text-[10px] px-2 py-0.5 rounded uppercase bg-[#202326] text-[#c0a477]">
                  {task.stage}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 8: Reality */}
      {activeTab === 'reality' && (
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
              REALITY CALIBRATION ({realityMetrics.length})
            </h3>
            <button
              onClick={() => onNavigate('reality_monitor')}
              className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
            >
              <span>Open Reality Monitor</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {realityMetrics.map((rm) => (
              <div key={rm.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#e7e2d9]">{rm.metricName}</span>
                  <span className="mono text-[10px] text-[#c0a477]">
                    {rm.variancePct === null ? 'N/A VARIANCE' : `${rm.variancePct > 0 ? '+' : ''}${rm.variancePct}% VARIANCE`}
                  </span>
                </div>
                <p className="text-[11px] text-[#777e80]">{rm.rootCauseAnalysis}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 9: Real Decision Versions, Hash-Chained Audit Log, & PDF/JSON/CSV Export */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                EXECUTIVE REPORT EXPORTS // {decision.code}
              </h3>
              <p className="text-[11px] text-[#777e80]">
                Export complete Board PDF briefs, structured JSON ledgers, or spreadsheet-ready CSV audit matrices.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => exportDecisionPdf(exportBundle)}
                className="px-3.5 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Board PDF Report</span>
              </button>
              <button
                onClick={() => exportDecisionCsv(exportBundle)}
                className="px-3.5 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/15 text-xs text-[#e7e2d9] flex items-center space-x-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#667f72]" />
                <span>Export CSV</span>
              </button>
              <button
                onClick={() => exportDecisionJson(exportBundle)}
                className="px-3.5 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/15 text-xs text-[#c0a477] flex items-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Immutable Version History */}
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                IMMUTABLE DECISION VERSIONS ({versions.length})
              </h3>
              {versions.length === 0 ? (
                <div className="p-4 rounded bg-[#111315] text-xs text-[#777e80]">
                  Current Version: v{decision.version}.0 (Updated {decision.updatedAt.slice(0, 10)}). Sign in to inspect multi-version snapshot diffs.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {versions.map((v) => (
                    <div key={v.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between mono">
                        <div className="flex items-center space-x-2">
                          <span className="text-[#c0a477] font-bold">v{v.version}.0</span>
                          {v.reSimulationRecommended && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#c85a5a]/20 text-[#c85a5a] uppercase">
                              Re-Sim Recommended
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#777e80]">{v.createdAt.slice(0, 19)}</span>
                      </div>
                      <div className="text-[#e7e2d9]">{v.changeSummary}</div>
                      <div className="text-[10px] mono text-[#777e80]">
                        Author: {v.authorEmail} | Changed: {(v.changedFields || []).join(', ')}
                      </div>
                      {v.impactedArtifacts && v.impactedArtifacts.length > 0 && (
                        <div className="pt-1 border-t border-[#e7e2d9]/5 text-[10px] text-[#c0a477] space-y-0.5">
                          {v.impactedArtifacts.map((art, i) => (
                            <div key={i}>
                              • Impacted {art.type}: {art.title} — {art.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cryptographic Audit Stream */}
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                TAMPER-EVIDENT AUDIT EVENTS ({auditEvents.length})
              </h3>
              {auditEvents.length === 0 ? (
                <div className="p-4 rounded bg-[#111315] text-xs text-[#777e80]">
                  Hash-chained PostgreSQL audit trail activates when signed into an organization workspace.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto font-mono text-[11px]">
                  {auditEvents.slice(0, 20).map((evt) => (
                    <div key={evt.id} className="p-2.5 rounded bg-[#111315] border border-[#e7e2d9]/5 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[#c0a477] font-semibold">{evt.action}</span>
                        <span className="text-[10px] text-[#777e80]">{evt.createdAt.slice(0, 19)}</span>
                      </div>
                      <div className="text-[#e7e2d9]/80">
                        {evt.entityType}:{evt.entityId} by {evt.userEmail}
                      </div>
                      <div className="text-[10px] text-[#667f72] truncate">SHA256: {evt.eventHash}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Strategic Decision Comparison Modal */}
      {showCompareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#111315] border border-[#c0a477]/40 rounded-lg w-full max-w-4xl max-h-[85vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
              <div className="flex items-center space-x-2">
                <GitCompare className="w-4 h-4 text-[#c0a477]" />
                <h2 className="text-sm font-bold text-[#e7e2d9]">Strategic Decision Portfolio Comparison</h2>
              </div>
              <button onClick={() => setShowCompareModal(false)} className="text-[#777e80] hover:text-[#e7e2d9]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {allDecisions.map((d) => {
                const selected = compareIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    onClick={() =>
                      setCompareIds((prev) =>
                        selected ? prev.filter((x) => x !== d.id) : prev.length < 4 ? [...prev, d.id] : prev
                      )
                    }
                    className={`px-3 py-1.5 rounded text-xs border ${
                      selected
                        ? 'bg-[#c0a477]/20 border-[#c0a477] text-[#c0a477]'
                        : 'bg-[#202326] border-[#e7e2d9]/10 text-[#777e80]'
                    }`}
                  >
                    {d.code}: {d.title.slice(0, 32)}
                  </button>
                );
              })}
            </div>

            <button
              onClick={handleRunComparison}
              disabled={compareIds.length < 2}
              className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs disabled:opacity-50"
            >
              Run Side-by-Side Comparison ({compareIds.length} Selected)
            </button>

            {compareResults && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {compareResults.map((row) => (
                  <div key={row.decision.id} className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/15 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="mono text-[#c0a477] font-bold">{row.decision.code}</span>
                      <span className="mono text-[10px] uppercase px-2 py-0.5 rounded bg-[#111315] text-[#667f72]">
                        Readiness: {row.scorecard.overallScore}/100
                      </span>
                    </div>
                    <div className="font-bold text-[#e7e2d9]">{row.decision.title}</div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#e7e2d9]/10 mono text-[11px]">
                      <div>Capital: ${(row.decision.capitalAllocation / 1000000).toFixed(2)}M</div>
                      <div>Horizon: {row.decision.timeHorizonMonths}mo</div>
                      <div>
                        Exp NPV:{' '}
                        {row.expectedNPV !== null && row.expectedNPV !== undefined
                          ? `$${(row.expectedNPV / 1000000).toFixed(2)}M`
                          : 'Unmodeled'}
                      </div>
                      <div>
                        IRR / Prob:{' '}
                        {row.expectedIRR !== null && row.expectedIRR !== undefined
                          ? `${row.expectedIRR}% (${row.probabilityOfProfitability ?? 0}%)`
                          : '—'}
                      </div>
                      <div>Verdict: {row.councilVerdict}</div>
                      <div>Consensus: {row.consensusScore}%</div>
                      <div>Evidence: {row.evidenceCount}</div>
                      <div>Conflicts: {row.openContradictions}</div>
                      <div>Hard Constraints: {row.hardConstraintsCount ?? 0}</div>
                      <div>Open Blockers: {row.openBlockersCount ?? 0}</div>
                    </div>
                    {row.tradeOffAssessment && (
                      <div className="text-[11px] text-[#777e80] pt-1 border-t border-[#e7e2d9]/5">
                        {row.tradeOffAssessment}
                      </div>
                    )}
                    {row.distinguishingAssumptions && row.distinguishingAssumptions.length > 0 && (
                      <div className="text-[10px] mono text-[#c0a477]">
                        Key Assumptions: {row.distinguishingAssumptions.join('; ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
