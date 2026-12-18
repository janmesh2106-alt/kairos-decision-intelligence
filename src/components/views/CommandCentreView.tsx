/**
 * KAIROS v1.0 // Executive Command Centre
 * Live situational awareness dashboard connected to real Scorecard, Council, Contradictions, and What-Changed Alerts
 */

import React from 'react';
import {
  Cpu,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  GitFork,
  ExternalLink,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import type {
  CouncilRun,
  Decision,
  EvidenceContradiction,
  EvidenceItem,
  ExecutionTask,
  RealityMetricTracking,
  ScorecardResult,
  WhatChangedAlert,
} from '../../types/kairos';
import type { NavViewId } from '../NavigationSidebar';

interface CommandCentreViewProps {
  decisions: Decision[];
  activeDecision: Decision | null;
  evidence: EvidenceItem[];
  contradictions: EvidenceContradiction[];
  councilRun: CouncilRun | null;
  tasks: ExecutionTask[];
  realityMetrics: RealityMetricTracking[];
  whatChanged: WhatChangedAlert[];
  scorecard: ScorecardResult | null;
  onSelectDecision: (d: Decision) => void;
  onNavigate: (view: NavViewId) => void;
  onOpenCreateModal: () => void;
}

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  decisions,
  activeDecision,
  evidence,
  contradictions,
  councilRun,
  tasks,
  realityMetrics,
  whatChanged,
  scorecard,
  onSelectDecision,
  onNavigate,
  onOpenCreateModal,
}) => {
  const scopedEvidence = activeDecision
    ? evidence.filter((e) => e.associatedDecisionId === activeDecision.id)
    : evidence;
  const scopedContradictions = activeDecision
    ? contradictions.filter((c) => c.decisionId === activeDecision.id)
    : contradictions;
  const scopedTasks = activeDecision
    ? tasks.filter((t) => t.decisionId === activeDecision.id)
    : tasks;
  const scopedRealityMetrics = activeDecision
    ? realityMetrics.filter((r) => r.decisionId === activeDecision.id)
    : realityMetrics;

  const activeCount = decisions.filter((d) => d.status !== 'archived').length;
  const inDeliberationCount = decisions.filter((d) =>
    ['investigating', 'simulating', 'recommended'].includes(d.status)
  ).length;
  const verifiedEvidenceCount = scopedEvidence.filter((e) => e.verificationStatus === 'verified').length;
  const pendingApprovalsCount = decisions.filter((d) => d.status === 'recommended').length;
  const inExecutionTasksCount = scopedTasks.filter((t) => ['in_progress', 'review'].includes(t.stage)).length;
  const blockedTasksCount = scopedTasks.filter((t) => t.stage === 'blocked' || t.isOverdue).length;
  const realityDeviationsCount = scopedRealityMetrics.filter(
    (r) => r.status === 'underperforming' || r.status === 'deviated'
  ).length;
  const unresolvedContradictionsCount = scopedContradictions.filter(
    (c) => c.resolutionStatus === 'unresolved'
  ).length;

  const recommendedAlt = councilRun?.alternatives?.find((a) => a.status === 'recommended');

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 lg:space-y-8 max-w-7xl mx-auto">
      {/* Top Executive Brief */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#e7e2d9]/10">
        <div>
          <div className="mono text-xs text-[#c0a477] font-semibold tracking-wider mb-1 flex items-center space-x-2">
            <span>ENTERPRISE STRATEGIC GOVERNANCE</span>
            <span className="text-[#777e80]">|</span>
            <span className="text-[#667f72]">EPISTEMIC & REALITY LOOP</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#e7e2d9]">Executive Command Centre</h1>
          <p className="text-xs text-[#777e80] mt-1 max-w-2xl leading-relaxed">
            Continuous decision lineage connecting Evidence Ingestion → 7-Agent Council → Correlated Monte Carlo Simulation → Multi-Reviewer Governance → Reality Calibration.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => onNavigate('simulation_chamber')}
            className="px-3.5 py-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-xs text-[#e7e2d9] font-medium transition-colors flex items-center space-x-2"
          >
            <Cpu className="w-4 h-4 text-[#c0a477]" />
            <span>Launch Simulation</span>
          </button>
          <button
            onClick={onOpenCreateModal}
            className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] text-xs font-semibold tracking-wider transition-colors flex items-center space-x-2 shadow-sm"
          >
            <span>NEW STRATEGIC DECISION</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Intelligence Indicators */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <div className="p-3.5 rounded bg-[#202326]/80 border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Active Decisions</div>
          <div className="text-2xl font-bold mono text-[#e7e2d9] mt-1">{activeCount}</div>
          <div className="text-[10px] text-[#c0a477] mt-0.5">{inDeliberationCount} in deliberation</div>
        </div>

        <div className="p-3.5 rounded bg-[#202326]/80 border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Evidence Claims</div>
          <div className="text-2xl font-bold mono text-[#e7e2d9] mt-1">{scopedEvidence.length}</div>
          <div className="text-[10px] text-[#667f72] mt-0.5">{verifiedEvidenceCount} verified facts</div>
        </div>

        <div className="p-3.5 rounded bg-[#202326]/80 border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Pending Approvals</div>
          <div className="text-2xl font-bold mono text-[#c0a477] mt-1">{pendingApprovalsCount}</div>
          <div className="text-[10px] text-[#777e80] mt-0.5">Awaiting quorum vote</div>
        </div>

        <div className="p-3.5 rounded bg-[#202326]/80 border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Active Workstreams</div>
          <div className="text-2xl font-bold mono text-[#e7e2d9] mt-1">{inExecutionTasksCount}</div>
          <div className="text-[10px] text-[#777e80] mt-0.5">
            {blockedTasksCount > 0 ? `${blockedTasksCount} blocked/overdue` : `${scopedTasks.length} total tasks`}
          </div>
        </div>

        <div className="p-3.5 rounded bg-[#202326]/80 border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Readiness Score</div>
          <div className="text-2xl font-bold mono text-[#c0a477] mt-1">
            {scorecard ? `${scorecard.overallScore}` : '—'}
          </div>
          <div className="text-[10px] text-[#667f72] mt-0.5 truncate">
            {scorecard ? scorecard.readinessBand : 'No decision selected'}
          </div>
        </div>

        <div className="p-3.5 rounded bg-[#c85a5a]/5 border border-[#c85a5a]/25">
          <div className="text-[10px] mono uppercase text-[#c85a5a] flex items-center space-x-1">
            <ShieldAlert className="w-3 h-3" />
            <span>Open Conflicts</span>
          </div>
          <div className="text-2xl font-bold mono text-[#c85a5a] mt-1">
            {unresolvedContradictionsCount + realityDeviationsCount}
          </div>
          <div className="text-[10px] text-[#c85a5a]/80 mt-0.5">
            {unresolvedContradictionsCount} conflicts • {realityDeviationsCount} variances
          </div>
        </div>
      </div>

      {/* Main Grid: Active Topology & Dynamic Executive Attention */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded bg-[#202326] border border-[#e7e2d9]/10 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-[#c0a477]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  LIVING INTELLIGENCE NETWORK // ACTIVE DECISION TOPOLOGY
                </h3>
              </div>
              <button
                onClick={() => onNavigate('intelligence_network')}
                className="text-xs text-[#c0a477] hover:underline flex items-center space-x-1"
              >
                <span>Open Interactive Graph</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              onClick={() => onNavigate('intelligence_network')}
              className="my-4 h-64 rounded bg-[#111315] border border-[#e7e2d9]/5 relative overflow-hidden cursor-pointer group flex items-center justify-center bg-terminal-grid"
            >
              <svg className="w-full h-full absolute inset-0 opacity-85" viewBox="0 0 600 240">
                <line x1="120" y1="120" x2="300" y2="70" stroke="#c0a477" strokeWidth="1.5" strokeOpacity="0.4" strokeDasharray="3 3" />
                <line x1="300" y1="70" x2="480" y2="130" stroke="#667f72" strokeWidth="1.5" strokeOpacity="0.5" />
                <line x1="300" y1="70" x2="280" y2="190" stroke="#777e80" strokeWidth="1" strokeOpacity="0.3" />
                <line x1="120" y1="120" x2="280" y2="190" stroke="#c85a5a" strokeWidth="1.5" strokeOpacity="0.4" />
                <line x1="280" y1="190" x2="480" y2="130" stroke="#c0a477" strokeWidth="1" strokeOpacity="0.3" />

                <g>
                  <circle cx="300" cy="64" r="24" fill="#202326" stroke="#c0a477" strokeWidth="2" />
                  <text x="300" y="67" textAnchor="middle" fill="#c0a477" fontSize="8.5" fontFamily="IBM Plex Mono" fontWeight="600">
                    {activeDecision ? activeDecision.code.slice(0, 12) : 'NONE'}
                  </text>
                  <text x="300" y="103" textAnchor="middle" fill="#e7e2d9" fontSize="11" fontFamily="Inter">
                    {activeDecision
                      ? activeDecision.title.length > 32
                        ? `${activeDecision.title.slice(0, 30)}...`
                        : activeDecision.title
                      : 'Create First Decision'}
                  </text>
                </g>

                <g>
                  <circle cx="115" cy="122" r="21" fill="#202326" stroke="#667f72" strokeWidth="1.5" />
                  <text x="115" y="125" textAnchor="middle" fill="#667f72" fontSize="8.5" fontFamily="IBM Plex Mono" fontWeight="600">
                    {scopedEvidence.length} EVD
                  </text>
                  <text x="115" y="156" textAnchor="middle" fill="#777e80" fontSize="10">
                    {verifiedEvidenceCount} Verified
                  </text>
                </g>

                <g>
                  <circle cx="485" cy="128" r="21" fill="#202326" stroke="#c85a5a" strokeWidth="1.5" />
                  <text x="485" y="131" textAnchor="middle" fill="#c85a5a" fontSize="8.5" fontFamily="IBM Plex Mono" fontWeight="600">
                    {unresolvedContradictionsCount} CONF
                  </text>
                  <text x="485" y="162" textAnchor="middle" fill="#777e80" fontSize="10">
                    Epistemic Conflicts
                  </text>
                </g>

                <g>
                  <circle cx="280" cy="190" r="18" fill="#202326" stroke="#c0a477" strokeWidth="1.5" />
                  <text x="280" y="193" textAnchor="middle" fill="#c0a477" fontSize="8.5" fontFamily="IBM Plex Mono" fontWeight="600">
                    {councilRun && councilRun.status !== 'idle' ? `${councilRun.consensusScore}%` : 'IDLE'}
                  </text>
                  <text x="280" y="222" textAnchor="middle" fill="#e7e2d9" fontSize="10">
                    {councilRun?.verdict || 'Council Standby'}
                  </text>
                </g>
              </svg>

              <div className="absolute bottom-3 right-3 text-[11px] mono text-[#c0a477] bg-[#202326]/90 px-2.5 py-1 rounded border border-[#c0a477]/30 flex items-center space-x-1.5 group-hover:scale-105 transition-transform">
                <span>EXPLORE INTELLIGENCE GRAPH</span>
                <ExternalLink className="w-3 h-3" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#e7e2d9]/10 text-xs">
            <div>
              <span className="text-[#777e80] block text-[10px] mono uppercase">Active Decision</span>
              <span className="font-semibold text-[#e7e2d9] truncate block">
                {activeDecision?.title || 'None Selected'}
              </span>
            </div>
            <div>
              <span className="text-[#777e80] block text-[10px] mono uppercase">Council Direction</span>
              <span className="text-[#667f72] font-semibold truncate block">
                {recommendedAlt?.title || councilRun?.verdict || 'Awaiting Council Run'}
              </span>
            </div>
            <div>
              <span className="text-[#777e80] block text-[10px] mono uppercase">Council Consensus</span>
              <span className="mono text-[#c0a477] font-semibold block">
                {councilRun && councilRun.status !== 'idle'
                  ? `${councilRun.consensusScore}% (${councilRun.verdict || 'Synthesized'})`
                  : 'Not yet executed'}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Executive Attention Panel */}
        <div className="rounded bg-[#202326] border border-[#e7e2d9]/10 p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-[#c0a477]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  WHAT-CHANGED ATTENTION
                </h3>
              </div>
              <span className="text-[10px] mono text-[#c0a477] bg-[#c0a477]/15 px-1.5 py-0.5 rounded">
                {whatChanged.length} SIGNALS
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {whatChanged.length === 0 ? (
                <div className="p-4 rounded bg-[#111315] border border-[#667f72]/25 text-xs text-[#777e80] flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-[#667f72] shrink-0 mt-0.5" />
                  <span>
                    No unresolved epistemic conflicts, stale assumptions, or critical variance alerts detected for the active decision.
                  </span>
                </div>
              ) : (
                <>
                  {whatChanged.slice(0, 3).map((alert) => (
                    <div
                      key={alert.id}
                      className={`p-3 rounded bg-[#111315] border-l-2 space-y-1 ${
                        alert.severity === 'critical'
                          ? 'border-[#c85a5a]'
                          : alert.severity === 'warning'
                          ? 'border-[#c0a477]'
                          : 'border-[#667f72]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-[#e7e2d9] leading-snug">{alert.title}</span>
                        <span
                          className={`text-[10px] mono uppercase shrink-0 ${
                            alert.severity === 'critical'
                              ? 'text-[#c85a5a]'
                              : alert.severity === 'warning'
                              ? 'text-[#c0a477]'
                              : 'text-[#667f72]'
                          }`}
                        >
                          {alert.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#777e80] leading-snug">{alert.detail}</p>
                      {alert.financialImplication && (
                        <div className="text-[10px] text-[#e7e2d9]/80 leading-snug">
                          Impact: {alert.financialImplication}
                        </div>
                      )}
                      {(alert.reSimulationRecommended || alert.humanReviewRequired) && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {alert.reSimulationRecommended && (
                            <span className="mono text-[9px] px-1.5 py-0.5 rounded bg-[#c0a477]/15 text-[#c0a477] border border-[#c0a477]/30">
                              RE-SIM RECOMMENDED
                            </span>
                          )}
                          {alert.humanReviewRequired && (
                            <span className="mono text-[9px] px-1.5 py-0.5 rounded bg-[#c85a5a]/15 text-[#c85a5a] border border-[#c85a5a]/30">
                              HUMAN REVIEW
                            </span>
                          )}
                        </div>
                      )}
                      <div className="text-[10px] mono text-[#c0a477] leading-snug">Action: {alert.recommendedAction}</div>
                    </div>
                  ))}
                  {whatChanged.length > 3 && (
                    <div className="text-[10px] mono text-[#777e80] text-right pt-0.5">
                      +{whatChanged.length - 3} additional signal(s) in Decision Lab
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#e7e2d9]/10 space-y-2">
            <button
              onClick={() => onNavigate('decision_lab')}
              className="w-full py-2 px-3 rounded bg-[#111315] hover:bg-[#292d30] text-xs font-medium text-[#e7e2d9] flex items-center justify-between transition-colors border border-[#e7e2d9]/10"
            >
              <span>Inspect Decision Scorecard</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#c0a477]" />
            </button>
            <button
              onClick={() => onNavigate('dependency_engine')}
              className="w-full py-2 px-3 rounded bg-[#292d30] hover:bg-[#343a3e] text-xs font-medium text-[#c0a477] flex items-center justify-between transition-colors"
            >
              <div className="flex items-center space-x-2">
                <GitFork className="w-3.5 h-3.5" />
                <span>Simulate Sensitivity Chain</span>
              </div>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Decision Portfolio Table */}
      <div className="rounded bg-[#202326] border border-[#e7e2d9]/10 p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
              DECISION PORTFOLIO // WORKSPACE LEDGER
            </h3>
            <p className="text-[11px] text-[#777e80]">
              Versioned strategic decisions linked to evidence, multi-agent findings, Monte Carlo runs, and execution tracking
            </p>
          </div>
          <button
            onClick={onOpenCreateModal}
            className="text-xs text-[#c0a477] hover:underline flex items-center space-x-1"
          >
            <span>+ Create Decision</span>
          </button>
        </div>

        {decisions.length === 0 ? (
          <div className="p-10 text-center space-y-3 bg-[#111315] rounded border border-[#e7e2d9]/10">
            <Layers className="w-8 h-8 text-[#c0a477] mx-auto opacity-75" />
            <div className="text-sm font-semibold text-[#e7e2d9]">Your Workspace Decision Ledger is Empty</div>
            <p className="text-xs text-[#777e80] max-w-md mx-auto">
              Formulate your first strategic decision to attach research evidence, run the 7-Agent Council, and execute Monte Carlo simulations.
            </p>
            <button
              onClick={onOpenCreateModal}
              className="px-4 py-2 rounded bg-[#c0a477] text-[#111315] font-semibold text-xs"
            >
              Create First Strategic Decision
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e7e2d9]/10 text-[10px] mono text-[#777e80] uppercase">
                  <th className="py-2 px-3">Code / Title</th>
                  <th className="py-2 px-3">Industry</th>
                  <th className="py-2 px-3">Capital Outlay</th>
                  <th className="py-2 px-3">Horizon</th>
                  <th className="py-2 px-3">Risk Profile</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e2d9]/5">
                {decisions.map((dec) => (
                  <tr
                    key={dec.id}
                    onClick={() => {
                      onSelectDecision(dec);
                      onNavigate('decision_lab');
                    }}
                    className={`hover:bg-[#292d30] cursor-pointer transition-colors ${
                      activeDecision?.id === dec.id ? 'bg-[#292d30]/60' : ''
                    }`}
                  >
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#e7e2d9] flex items-center space-x-2">
                        <span className="mono text-[#c0a477] text-[11px]">{dec.code}</span>
                        <span>{dec.title}</span>
                      </div>
                      <div className="text-[11px] text-[#777e80] truncate max-w-[420px]">
                        {dec.problemStatement}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#777e80]">{dec.industry}</td>
                    <td className="py-3 px-3 mono text-[#c0a477]">
                      ${(dec.capitalAllocation / 1000000).toFixed(2)}M
                    </td>
                    <td className="py-3 px-3 mono text-[#777e80]">{dec.timeHorizonMonths} mo</td>
                    <td className="py-3 px-3">
                      <span className="mono text-[10px] px-2 py-0.5 rounded bg-[#111315] uppercase border border-[#e7e2d9]/10 text-[#777e80]">
                        {dec.riskTolerance}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`mono text-[10px] px-2 py-0.5 rounded uppercase font-semibold ${
                          dec.status === 'recommended'
                            ? 'bg-[#c0a477]/15 text-[#c0a477] border border-[#c0a477]/30'
                            : dec.status === 'approved' || dec.status === 'in_execution'
                            ? 'bg-[#667f72]/15 text-[#667f72] border border-[#667f72]/30'
                            : 'bg-[#292d30] text-[#777e80]'
                        }`}
                      >
                        {dec.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDecision(dec);
                          onNavigate('decision_lab');
                        }}
                        className="px-2.5 py-1 rounded bg-[#111315] hover:bg-[#202326] text-[11px] text-[#c0a477] border border-[#e7e2d9]/10"
                      >
                        Open Lab
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
