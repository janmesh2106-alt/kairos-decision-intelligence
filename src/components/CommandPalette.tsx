/**
 * KAIROS v1.0 // Global Command Palette (Cmd+K)
 * Searches across decisions, evidence claims, execution tasks, graph entities, and environments
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Layers,
  Activity,
  Users,
  Cpu,
  GitFork,
  Compass,
  BookOpen,
  ArrowRight,
  CheckSquare,
  Share2,
} from 'lucide-react';
import type {
  CouncilRun,
  Decision,
  EvidenceDocumentRecord,
  EvidenceItem,
  ExecutionTask,
  GraphEntity,
  RealityMetricTracking,
  SavedSimulationRun,
} from '../types/kairos';
import type { NavViewId } from './NavigationSidebar';
import { KairosAPI } from '../services/api';

interface CommandPaletteProps {
  isOpen: boolean;
  isAuthenticated: boolean;
  onClose: () => void;
  decisions: Decision[];
  evidence: EvidenceItem[];
  evidenceDocuments?: EvidenceDocumentRecord[];
  tasks: ExecutionTask[];
  graphEntities: GraphEntity[];
  simulationRuns?: SavedSimulationRun[];
  realityMetrics?: RealityMetricTracking[];
  councilRun?: CouncilRun | null;
  onSelectDecision: (decision: Decision) => void;
  onSelectView: (view: NavViewId) => void;
  onOpenCreateModal: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  isAuthenticated,
  onClose,
  decisions,
  evidence,
  evidenceDocuments = [],
  tasks,
  graphEntities,
  simulationRuns = [],
  realityMetrics = [],
  councilRun = null,
  onSelectDecision,
  onSelectView,
  onOpenCreateModal,
}) => {
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<{
    decisions: Decision[];
    evidence: EvidenceItem[];
    evidenceDocuments?: EvidenceDocumentRecord[];
    tasks: ExecutionTask[];
    graphEntities: GraphEntity[];
    councilRuns?: CouncilRun[];
    simulationRuns?: SavedSimulationRun[];
    realityMetrics?: RealityMetricTracking[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setRemoteResults(null);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const q = query.trim();
    if (!isOpen || !isAuthenticated || q.length < 2) {
      setRemoteResults(null);
      return;
    }
    const timer = setTimeout(() => {
      KairosAPI.globalSearch(q)
        .then((res) => setRemoteResults(res))
        .catch(() => setRemoteResults(null));
    }, 180);
    return () => clearTimeout(timer);
  }, [query, isOpen, isAuthenticated]);

  if (!isOpen) return null;

  const qLower = query.trim().toLowerCase();

  const filteredDecisions =
    remoteResults?.decisions ||
    decisions.filter(
      (d) =>
        d.title.toLowerCase().includes(qLower) ||
        d.code.toLowerCase().includes(qLower) ||
        d.industry.toLowerCase().includes(qLower)
    );

  const filteredEvidence =
    qLower.length >= 2
      ? remoteResults?.evidence ||
        evidence
          .filter(
            (e) =>
              e.title.toLowerCase().includes(qLower) ||
              e.extractedClaim.toLowerCase().includes(qLower) ||
              e.sourceDocument.toLowerCase().includes(qLower)
          )
          .slice(0, 5)
      : [];

  const filteredDocuments =
    qLower.length >= 2
      ? remoteResults?.evidenceDocuments ||
        evidenceDocuments
          .filter(
            (d) =>
              d.fileName.toLowerCase().includes(qLower) ||
              d.extractedText.slice(0, 1200).toLowerCase().includes(qLower)
          )
          .slice(0, 4)
      : [];

  const filteredTasks =
    qLower.length >= 2
      ? remoteResults?.tasks ||
        tasks
          .filter(
            (t) =>
              t.title.toLowerCase().includes(qLower) ||
              t.owner.toLowerCase().includes(qLower)
          )
          .slice(0, 5)
      : [];

  const filteredEntities =
    qLower.length >= 2
      ? remoteResults?.graphEntities ||
        graphEntities
          .filter(
            (g) =>
              g.label.toLowerCase().includes(qLower) ||
              g.cluster.toLowerCase().includes(qLower)
          )
          .slice(0, 5)
      : [];

  const localCouncilList = councilRun ? [councilRun] : [];
  const filteredCouncilRuns =
    qLower.length >= 2
      ? remoteResults?.councilRuns ||
        localCouncilList.filter(
          (cr) =>
            (cr.verdict || '').toLowerCase().includes(qLower) ||
            cr.synthesizedRecommendation.toLowerCase().includes(qLower)
        )
      : [];

  const filteredSimRuns =
    qLower.length >= 2
      ? remoteResults?.simulationRuns ||
        simulationRuns
          .filter(
            (s) =>
              s.scenarioName.toLowerCase().includes(qLower) ||
              s.modelVersion.toLowerCase().includes(qLower)
          )
          .slice(0, 5)
      : [];

  const filteredRealityMetrics =
    qLower.length >= 2
      ? remoteResults?.realityMetrics ||
        realityMetrics
          .filter(
            (r) =>
              r.metricName.toLowerCase().includes(qLower) ||
              r.lessonLearned.toLowerCase().includes(qLower) ||
              r.rootCauseAnalysis.toLowerCase().includes(qLower)
          )
          .slice(0, 5)
      : [];

  const allEnvironments: { id: NavViewId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'command_centre', label: 'Executive Command Centre', icon: Activity },
    { id: 'decision_lab', label: 'Decision Lab Workspace', icon: Layers },
    { id: 'intelligence_network', label: 'Living Intelligence Network Graph', icon: Share2 },
    { id: 'agent_council', label: '7-Agent Deliberation Council', icon: Users },
    { id: 'simulation_chamber', label: 'Quantitative Simulation Chamber', icon: Cpu },
    { id: 'dependency_engine', label: 'Decision Dependency Engine', icon: GitFork },
    { id: 'execution_room', label: 'Execution Room Kanban', icon: CheckSquare },
    { id: 'reality_monitor', label: 'Prediction vs Reality Monitor', icon: Compass },
    { id: 'research_library', label: 'Epistemic Research & Evidence Library', icon: BookOpen },
  ];
  const environments = allEnvironments.filter((env) => env.label.toLowerCase().includes(qLower));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-[#111315] border border-[#c0a477]/40 rounded-lg w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[#e7e2d9]/10 flex items-center space-x-3 bg-[#202326]">
          <Search className="w-4 h-4 text-[#c0a477]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search decisions, evidence, council verdicts, simulations, tasks, reality logs..."
            className="flex-1 bg-transparent text-sm text-[#e7e2d9] placeholder-[#777e80] focus:outline-none"
          />
          <kbd className="mono text-[10px] text-[#777e80] bg-[#111315] px-1.5 py-0.5 rounded border border-[#e7e2d9]/10">
            ESC
          </kbd>
        </div>

        <div className="p-2 max-h-[28rem] overflow-y-auto space-y-4">
          <div>
            <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
              QUICK COMMANDS
            </div>
            <button
              onClick={() => {
                onClose();
                onOpenCreateModal();
              }}
              className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
            >
              <div className="flex items-center space-x-2">
                <span className="mono text-[#c0a477] font-semibold">+</span>
                <span>Formulate New Strategic Decision</span>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-[#777e80]" />
            </button>
          </div>

          {filteredDecisions.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                STRATEGIC DECISIONS ({filteredDecisions.length})
              </div>
              {filteredDecisions.map((dec) => (
                <button
                  key={dec.id}
                  onClick={() => {
                    onSelectDecision(dec);
                    onSelectView('decision_lab');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center space-x-2 min-w-0 pr-2">
                    <span className="mono text-[#c0a477] font-semibold shrink-0">{dec.code}</span>
                    <span className="truncate">{dec.title}</span>
                  </div>
                  <span className="mono text-[10px] text-[#777e80] uppercase border border-[#e7e2d9]/10 px-1 rounded shrink-0">
                    {dec.status}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredEvidence.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                EVIDENCE CLAIMS ({filteredEvidence.length})
              </div>
              {filteredEvidence.map((ev) => (
                <button
                  key={ev.id}
                  onClick={() => {
                    onSelectView('research_library');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <div className="truncate pr-3">
                    <span className="mono text-[10px] text-[#667f72] mr-2">[{ev.epistemicType}]</span>
                    <span>{ev.title}</span>
                  </div>
                  <span className="mono text-[10px] text-[#777e80] shrink-0">{ev.confidenceScore}%</span>
                </button>
              ))}
            </div>
          )}

          {filteredDocuments.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                RESEARCH DOCUMENTS ({filteredDocuments.length})
              </div>
              {filteredDocuments.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => {
                    onSelectView('research_library');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">{doc.fileName}</span>
                  <span className="mono text-[10px] text-[#667f72] shrink-0">
                    {doc.extractedClaimsCount ?? 0} claims
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredCouncilRuns.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                COUNCIL DELIBERATIONS ({filteredCouncilRuns.length})
              </div>
              {filteredCouncilRuns.map((cr) => (
                <button
                  key={cr.id}
                  onClick={() => {
                    onSelectView('agent_council');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">{cr.synthesizedRecommendation}</span>
                  <span className="mono text-[10px] text-[#c0a477] shrink-0">
                    {cr.verdict || `${cr.consensusScore}%`}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredSimRuns.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                MONTE CARLO SIMULATIONS ({filteredSimRuns.length})
              </div>
              {filteredSimRuns.map((sr) => (
                <button
                  key={sr.id}
                  onClick={() => {
                    onSelectView('simulation_chamber');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">
                    {sr.scenarioName} • {sr.iterations.toLocaleString()} iterations
                  </span>
                  <span className="mono text-[10px] text-[#667f72] shrink-0">
                    NPV ${(sr.output.expectedNPV / 1000000).toFixed(2)}M
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredRealityMetrics.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                REALITY OBSERVATIONS ({filteredRealityMetrics.length})
              </div>
              {filteredRealityMetrics.map((rm) => (
                <button
                  key={rm.id}
                  onClick={() => {
                    onSelectView('reality_monitor');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">{rm.metricName}</span>
                  <span className="mono text-[10px] text-[#c0a477] shrink-0">
                    {rm.assumptionAccuracyRating}% acc
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredTasks.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                EXECUTION MILESTONES ({filteredTasks.length})
              </div>
              {filteredTasks.map((tk) => (
                <button
                  key={tk.id}
                  onClick={() => {
                    onSelectView('execution_room');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">{tk.title}</span>
                  <span className="mono text-[10px] text-[#c0a477] uppercase shrink-0">{tk.stage}</span>
                </button>
              ))}
            </div>
          )}

          {filteredEntities.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                INTELLIGENCE GRAPH ENTITIES ({filteredEntities.length})
              </div>
              {filteredEntities.map((ge) => (
                <button
                  key={ge.id}
                  onClick={() => {
                    onSelectView('intelligence_network');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center justify-between"
                >
                  <span className="truncate pr-3">{ge.label}</span>
                  <span className="mono text-[10px] text-[#777e80] uppercase shrink-0">{ge.type}</span>
                </button>
              ))}
            </div>
          )}

          {environments.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] mono text-[#777e80] uppercase tracking-wider">
                ENVIRONMENTS
              </div>
              {environments.map((env) => {
                const Icon = env.icon;
                return (
                  <button
                    key={env.id}
                    onClick={() => {
                      onSelectView(env.id);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2 rounded text-xs text-[#e7e2d9] hover:bg-[#202326] flex items-center space-x-2.5 transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#c0a477]" />
                    <span>{env.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
