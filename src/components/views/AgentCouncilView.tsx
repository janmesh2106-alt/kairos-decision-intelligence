/**
 * KAIROS v1.0 // 7-Agent Council Deliberation Chamber
 * Genuine 7-stage multi-agent orchestration, honest sourceMode labeling (Gemini 4 vs Partial Fallback vs Deterministic Fallback vs Demo Sandbox),
 * preserved disagreements with driving evidence/assumptions, areas of agreement, alternatives evaluation, and live token/cost metrics
 */

import React, { useEffect, useState } from 'react';
import {
  Play,
  RotateCw,
  ShieldCheck,
  AlertTriangle,
  GitMerge,
  Sparkles,
  Terminal,
  Swords,
  CheckCircle2,
  Layers,
  Scale,
} from 'lucide-react';
import type { CouncilRun, Decision } from '../../types/kairos';
import { AGENT_PROFILES } from '../../data/seedData';

interface AgentCouncilViewProps {
  decision: Decision | null;
  councilRun: CouncilRun | null;
  onExecuteCouncil: (decisionId: string) => Promise<void>;
}

export const AgentCouncilView: React.FC<AgentCouncilViewProps> = ({
  decision,
  councilRun,
  onExecuteCouncil,
}) => {
  const [selectedAgentRole, setSelectedAgentRole] = useState<string>('arbiter');
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [executionLog, setExecutionLog] = useState<string[]>([]);

  useEffect(() => {
    setExecutionLog([]);
    setSelectedAgentRole('arbiter');
  }, [decision?.id]);

  const handleRunDeliberation = async () => {
    if (!decision) return;
    setIsExecuting(true);
    const ts = () => new Date().toISOString().substring(11, 19);
    setExecutionLog([
      `[${ts()}] Stage 1-2: Preparing ${decision.code} (${decision.industry} • ${decision.geographicScope}) & slicing evidence...`,
      `[${ts()}] Stage 3: Dispatching 5 independent specialists in parallel (Strategist, Researcher, Financial Analyst, Simulator, Risk Officer)...`,
      `[${ts()}] Stage 4-7: Assembling cross-review dossier, adversarial Red Team challenge, and final Arbiter synthesis...`,
    ]);

    try {
      await onExecuteCouncil(decision.id);
      setExecutionLog((prev) => [
        ...prev,
        `[${ts()}] 7-stage council synthesis complete for ${decision.code}${decision.isDemo ? ' (Demo Sandbox session).' : ' and persisted to PostgreSQL.'}`,
      ]);
    } finally {
      setIsExecuting(false);
    }
  };

  const selectedProfile = AGENT_PROFILES.find((p) => p.role === selectedAgentRole) || AGENT_PROFILES[6];
  const selectedFinding = councilRun?.findings.find((f) => f.agentRole === selectedAgentRole);

  const sourceModeLabel =
    councilRun?.sourceMode === 'gemini'
      ? `LIVE GEMINI (${councilRun.modelUsed})`
      : councilRun?.sourceMode === 'partial_fallback'
      ? `PARTIAL FALLBACK (${councilRun.modelUsed})`
      : councilRun?.sourceMode === 'demo_sandbox'
      ? 'DEMO SANDBOX'
      : 'DETERMINISTIC FALLBACK';

  const isFallbackMode =
    councilRun?.sourceMode === 'deterministic_fallback' || councilRun?.sourceMode === 'partial_fallback';

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              COUNCIL CHAMBER // 7 AGENTS
            </span>
            <span className="mono text-xs text-[#777e80]">DECISION: {decision?.code || 'None Selected'}</span>
            {councilRun && councilRun.status !== 'idle' && (
              <span
                className={`mono text-[11px] px-2 py-0.5 rounded flex items-center space-x-1 border ${
                  councilRun.sourceMode === 'gemini'
                    ? 'text-[#667f72] bg-[#667f72]/10 border-[#667f72]/30'
                    : councilRun.sourceMode === 'partial_fallback' || councilRun.sourceMode === 'deterministic_fallback'
                    ? 'text-[#c85a5a] bg-[#c85a5a]/10 border-[#c85a5a]/30'
                    : 'text-[#c0a477] bg-[#c0a477]/10 border-[#c0a477]/30'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{sourceModeLabel}</span>
              </span>
            )}
            {councilRun?.promptVersion && (
              <span className="mono text-[10px] text-[#777e80]">{councilRun.promptVersion}</span>
            )}
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            {decision ? decision.title : 'Multi-Agent Deliberation & Adversarial Synthesis'}
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            {decision
              ? `${decision.organization} • ${decision.industry} • ${decision.geographicScope} — 7-stage council deliberation across parallel specialists, Red Team challenge, and Arbiter synthesis.`
              : '7-stage deliberation: parallel specialist analysis across 5 mandates, cross-agent review, sequential Adversarial Red Team challenge, and final Arbiter synthesis.'}
          </p>
        </div>

        <div className="flex items-center space-x-3 shrink-0">
          <div className="text-right">
            <div className="text-[10px] mono uppercase text-[#777e80]">Consensus</div>
            <div className="text-xl font-bold mono text-[#c0a477]">
              {councilRun && councilRun.status !== 'idle' ? `${councilRun.consensusScore}%` : '—'}
            </div>
          </div>

          <div className="h-8 w-px bg-[#e7e2d9]/10" />

          <button
            onClick={handleRunDeliberation}
            disabled={isExecuting || !decision}
            className="px-5 py-2.5 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wider transition-all disabled:opacity-50 flex items-center space-x-2 shadow-md"
          >
            {isExecuting ? <RotateCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isExecuting ? 'DELIBERATING...' : 'CONVENE COUNCIL'}</span>
          </button>
        </div>
      </div>

      {/* Honest Fallback / Partial Fallback Warning */}
      {isFallbackMode && (
        <div className="p-4 rounded bg-[#c85a5a]/10 border border-[#c85a5a]/40 flex items-start space-x-3 text-xs">
          <AlertTriangle className="w-4 h-4 text-[#c85a5a] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-[#e7e2d9]">
              {councilRun?.sourceMode === 'partial_fallback'
                ? 'Partial Deterministic Fallback Active'
                : 'Deterministic Fallback Synthesis Active'}
            </div>
            <div className="text-[#777e80]">
              {councilRun?.sourceMode === 'partial_fallback'
                ? 'One or more individual agent stages encountered an AI error and used deterministic fallback; remaining stages ran on live Gemini 4.'
                : 'Live Gemini inference was unavailable or unconfigured; this council verdict was synthesized by deterministic fallback heuristics rather than live LLM reasoning.'}
            </div>
          </div>
        </div>
      )}

      {/* 7-Agent Roster */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {AGENT_PROFILES.map((agent) => {
          const isSelected = selectedAgentRole === agent.role;
          const finding = councilRun?.findings.find((f) => f.agentRole === agent.role);
          return (
            <button
              key={agent.role}
              onClick={() => setSelectedAgentRole(agent.role)}
              className={`p-3 rounded text-left transition-all border flex flex-col justify-between h-28 ${
                isSelected
                  ? 'bg-[#292d30] border-[#c0a477] shadow-lg'
                  : 'bg-[#202326] border-[#e7e2d9]/10 hover:border-[#e7e2d9]/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="mono text-[10px] text-[#c0a477] font-semibold">{agent.badge}</span>
                <span
                  className={`w-2 h-2 rounded-full ${
                    finding?.sourceMode === 'deterministic_fallback'
                      ? 'bg-[#c85a5a]'
                      : finding
                      ? 'bg-[#667f72]'
                      : 'bg-[#777e80]/40'
                  }`}
                />
              </div>
              <div>
                <div className="text-xs font-bold text-[#e7e2d9] truncate">{agent.name}</div>
                <div className="text-[10px] text-[#777e80] truncate">{agent.title}</div>
              </div>
              <div className="text-[10px] mono text-[#c0a477] pt-1 border-t border-[#e7e2d9]/5 flex items-center justify-between">
                <span>{finding ? `${finding.confidence}% CONF` : 'STANDBY'}</span>
                {finding?.sourceMode === 'deterministic_fallback' && (
                  <span className="text-[#c85a5a] text-[9px]">FB</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Inspector & Right Synthesis Column */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Selected Agent Dossier */}
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-5">
            <div className="flex items-start justify-between pb-4 border-b border-[#e7e2d9]/10 gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-[#c0a477] font-semibold">{selectedProfile.badge}</span>
                  <h3 className="text-sm font-bold text-[#e7e2d9]">
                    {selectedProfile.name} — {selectedProfile.title}
                  </h3>
                  {selectedFinding?.stage && (
                    <span className="mono text-[10px] px-1.5 py-0.5 rounded bg-[#111315] text-[#777e80] uppercase border border-[#e7e2d9]/10">
                      {selectedFinding.stage.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#777e80] mt-1">{selectedProfile.mandate}</p>
              </div>
              <div className="text-right shrink-0">
                <span className="mono text-[10px] text-[#777e80] uppercase block">Confidence</span>
                <span className="mono text-lg font-bold text-[#667f72]">
                  {selectedFinding ? `${selectedFinding.confidence}%` : '—'}
                </span>
              </div>
            </div>

            {!selectedFinding ? (
              <div className="p-8 text-center rounded bg-[#111315] border border-[#e7e2d9]/5 text-xs text-[#777e80]">
                Click <strong className="text-[#c0a477]">CONVENE COUNCIL</strong> to generate multi-agent analysis for {decision?.code || 'this decision'}.
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <span className="text-[10px] mono uppercase text-[#777e80] block">Core Evaluative Finding</span>
                  <div className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/5 text-xs text-[#e7e2d9] leading-relaxed italic">
                    "{selectedFinding.summary}"
                  </div>
                  {selectedFinding.confidenceRationale && (
                    <div className="text-[11px] text-[#c0a477] bg-[#111315]/70 px-3 py-2 rounded border border-[#c0a477]/20">
                      <span className="mono text-[10px] uppercase mr-1.5">CONFIDENCE RATIONALE:</span>
                      {selectedFinding.confidenceRationale}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] mono uppercase text-[#777e80] block">
                    Reasoning Chain ({selectedFinding.reasoningSteps.length} Steps)
                  </span>
                  <div className="space-y-2">
                    {selectedFinding.reasoningSteps.map((step, idx) => (
                      <div key={idx} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/5 flex items-start space-x-3 text-xs">
                        <span className="mono font-bold text-[#c0a477] shrink-0 text-[11px]">0{idx + 1}.</span>
                        <span className="text-[#e7e2d9] leading-relaxed">{step}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#e7e2d9]/10">
                  <div className="space-y-2">
                    <span className="text-[10px] mono uppercase text-[#c0a477] font-semibold flex items-center space-x-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Assumptions Challenged</span>
                    </span>
                    <ul className="space-y-1.5 text-xs text-[#e7e2d9]">
                      {selectedFinding.assumptionsChallenged.map((a, i) => (
                        <li key={i}>› {a}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <span className="text-[10px] mono uppercase text-[#c85a5a] font-semibold flex items-center space-x-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Risks & Blindspots</span>
                    </span>
                    <ul className="space-y-1.5 text-xs text-[#e7e2d9]">
                      {selectedFinding.risksIdentified.map((r, i) => (
                        <li key={i}>› {r}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {((selectedFinding.uncertainties && selectedFinding.uncertainties.length > 0) ||
                  selectedFinding.recommendations.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#e7e2d9]/10">
                    {selectedFinding.uncertainties && selectedFinding.uncertainties.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] mono uppercase text-[#777e80] block">Explicit Uncertainties</span>
                        <ul className="space-y-1 text-xs text-[#777e80]">
                          {selectedFinding.uncertainties.map((u, i) => (
                            <li key={i}>• {u}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedFinding.recommendations.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] mono uppercase text-[#667f72] block">Agent Recommendations</span>
                        <ul className="space-y-1 text-xs text-[#e7e2d9]">
                          {selectedFinding.recommendations.map((rec, i) => (
                            <li key={i}>→ {rec}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#e7e2d9]/5 mono text-[10px] text-[#777e80]">
                  <span>EVIDENCE REFS: {selectedFinding.evidenceIds.length ? selectedFinding.evidenceIds.join(', ') : 'None'}</span>
                  {selectedFinding.tokenUsage ? <span>• TOKENS: {selectedFinding.tokenUsage.toLocaleString()}</span> : null}
                  {selectedFinding.executionDurationMs ? <span>• {selectedFinding.executionDurationMs}ms</span> : null}
                  {selectedFinding.sourceMode && <span>• MODE: {selectedFinding.sourceMode}</span>}
                </div>
              </>
            )}
          </div>

          {/* Strategic Alternatives Matrix */}
          {councilRun?.alternatives && councilRun.alternatives.length > 0 && (
            <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
              <div className="flex items-center space-x-2">
                <Scale className="w-4 h-4 text-[#c0a477]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  EVALUATED STRATEGIC ALTERNATIVES ({councilRun.alternatives.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {councilRun.alternatives.map((alt) => (
                  <div
                    key={alt.id}
                    className={`p-3.5 rounded border text-xs space-y-2 ${
                      alt.status === 'recommended'
                        ? 'bg-[#667f72]/10 border-[#667f72]/40'
                        : 'bg-[#111315] border-[#e7e2d9]/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`mono text-[10px] uppercase font-bold ${
                          alt.status === 'recommended'
                            ? 'text-[#667f72]'
                            : alt.status === 'viable_alternative'
                            ? 'text-[#c0a477]'
                            : 'text-[#c85a5a]'
                        }`}
                      >
                        {alt.status.replace(/_/g, ' ')}
                      </span>
                      <span className="mono text-xs font-bold text-[#e7e2d9]">{alt.score}/100</span>
                    </div>
                    <div className="font-semibold text-[#e7e2d9] leading-snug">{alt.title}</div>
                    <div className="grid grid-cols-2 gap-1 mono text-[10px] text-[#777e80]">
                      <span>EV: ${(alt.expectedValue / 1_000_000).toFixed(2)}M</span>
                      <span>Risk: {alt.riskScore}/100</span>
                    </div>
                    {alt.rejectionReason && (
                      <div className="text-[11px] text-[#c85a5a] pt-1 border-t border-[#e7e2d9]/5">
                        {alt.rejectionReason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Col: Verdict, Agreement/Uncertainty, Disagreements, Pipeline Trace & Telemetry */}
        <div className="space-y-6">
          <div className="p-6 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <GitMerge className="w-4 h-4 text-[#c0a477]" />
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">ARBITER VERDICT</h3>
              </div>
              {councilRun?.verdict && (
                <span className="mono text-[10px] px-2 py-0.5 rounded bg-[#c0a477]/20 text-[#c0a477] font-bold uppercase">
                  {councilRun.verdict}
                </span>
              )}
            </div>

            <p className="text-xs text-[#e7e2d9] leading-relaxed">
              {councilRun?.synthesizedRecommendation || 'No council run completed yet.'}
            </p>

            <div className="p-2.5 rounded bg-[#111315] border border-[#e7e2d9]/10 text-[11px] text-[#777e80]">
              <span className="mono text-[10px] text-[#c0a477] uppercase font-semibold mr-1.5">ADVISORY ONLY:</span>
              Council verdict does not approve capital execution. Human governance approval must be recorded in Decision Lab.
            </div>
          </div>

          {/* Areas of Agreement & Unresolved Uncertainties */}
          {councilRun && ((councilRun.areasOfAgreement?.length ?? 0) > 0 || councilRun.unresolvedUncertainties.length > 0) && (
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4 text-xs">
              {councilRun.areasOfAgreement && councilRun.areasOfAgreement.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center space-x-1.5 mono text-[10px] uppercase text-[#667f72] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>AREAS OF CONVERGENCE ({councilRun.areasOfAgreement.length})</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-[#e7e2d9]">
                    {councilRun.areasOfAgreement.map((item, idx) => (
                      <li key={idx}>› {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {councilRun.unresolvedUncertainties.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#e7e2d9]/10">
                  <div className="mono text-[10px] uppercase text-[#c0a477] font-semibold">
                    UNRESOLVED UNCERTAINTIES ({councilRun.unresolvedUncertainties.length})
                  </div>
                  <ul className="space-y-1 text-[11px] text-[#777e80]">
                    {councilRun.unresolvedUncertainties.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Preserved Agent Disagreements */}
          {councilRun?.disagreements && councilRun.disagreements.length > 0 && (
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
              <div className="flex items-center space-x-2 text-xs font-mono uppercase text-[#c0a477]">
                <Swords className="w-4 h-4" />
                <span>AGENT DISAGREEMENTS ({councilRun.disagreements.length})</span>
              </div>
              {councilRun.disagreements.map((d) => (
                <div key={d.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#e7e2d9]">{d.topic}</span>
                    <span className="mono text-[9px] uppercase text-[#c85a5a]">{d.severity}</span>
                  </div>
                  <div className="text-[#667f72]">
                    <span className="mono font-semibold">{d.agentA}:</span> {d.positionA}
                  </div>
                  <div className="text-[#c85a5a]">
                    <span className="mono font-semibold">{d.agentB}:</span> {d.positionB}
                  </div>
                  {d.drivingEvidence && d.drivingEvidence.length > 0 && (
                    <div className="mono text-[10px] text-[#777e80]">
                      Evidence: {d.drivingEvidence.join(', ')}
                    </div>
                  )}
                  {d.drivingAssumptions && d.drivingAssumptions.length > 0 && (
                    <div className="mono text-[10px] text-[#777e80]">
                      Assumptions: {d.drivingAssumptions.join('; ')}
                    </div>
                  )}
                  <div className="text-[#c0a477] pt-1 border-t border-[#e7e2d9]/5">
                    Arbiter: {d.arbiterResolution}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 7-Stage Pipeline Trace */}
          {councilRun?.orchestrationStages && councilRun.orchestrationStages.length > 0 && (
            <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-2.5">
              <div className="flex items-center space-x-1.5 mono text-[10px] uppercase text-[#c0a477]">
                <Layers className="w-3.5 h-3.5" />
                <span>7-STAGE ORCHESTRATION TRACE</span>
              </div>
              <div className="space-y-1.5">
                {councilRun.orchestrationStages.map((st) => (
                  <div
                    key={st.stageNumber}
                    className="px-2.5 py-1.5 rounded bg-[#111315] border border-[#e7e2d9]/5 flex items-center justify-between gap-2 text-[10px] mono"
                  >
                    <div className="truncate">
                      <span className="text-[#c0a477] mr-1.5">S{st.stageNumber}</span>
                      <span className="text-[#e7e2d9]">{st.name}</span>
                    </div>
                    <div className="shrink-0 flex items-center space-x-2">
                      <span className="text-[#777e80]">{st.durationMs}ms</span>
                      <span
                        className={`uppercase ${
                          st.status === 'completed' ? 'text-[#667f72]' : 'text-[#c85a5a]'
                        }`}
                      >
                        {st.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Token & Cost Telemetry Log */}
          <div className="p-5 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between text-[#777e80] border-b border-[#e7e2d9]/10 pb-2">
              <div className="flex items-center space-x-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#c0a477]" />
                <span className="text-[10px] uppercase">TELEMETRY & COST</span>
              </div>
              <span className="text-[10px] text-[#667f72]">
                {councilRun?.estimatedCostUsd !== undefined
                  ? `$${councilRun.estimatedCostUsd.toFixed(4)} EST`
                  : 'NO RUN'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[10px] bg-[#202326] p-2.5 rounded">
              <div>
                <div className="text-[#777e80]">PROMPT</div>
                <div className="text-[#e7e2d9] font-bold">
                  {(councilRun?.promptTokens || 0).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[#777e80]">OUTPUT</div>
                <div className="text-[#e7e2d9] font-bold">
                  {(councilRun?.outputTokens || 0).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[#777e80]">TOTAL TOKENS</div>
                <div className="text-[#c0a477] font-bold">
                  {(councilRun?.tokenUsage || 0).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="space-y-1 text-[11px] text-[#777e80] max-h-40 overflow-y-auto">
              {executionLog.length > 0 ? (
                executionLog.map((log, i) => <div key={i}>{log}</div>)
              ) : councilRun && councilRun.findings.length > 0 ? (
                councilRun.findings.map((f) => (
                  <div key={f.agentRole}>
                    [{f.timestamp.slice(11, 19)}] {f.agentName} ({f.confidence}% conf{f.tokenUsage ? `, ${f.tokenUsage} tok` : ''})
                  </div>
                ))
              ) : (
                <div>Council idle — awaiting execution command.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
