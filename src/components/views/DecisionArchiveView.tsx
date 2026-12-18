/**
 * KAIROS// Decision Archive
 * Historical repository with retrospective comparison, post-mortems, and audit exports
 */

import React, { useState } from 'react';
import {
  Archive,
  Search,
  Download,
  ChevronRight,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import type {
  CouncilRun,
  Decision,
  EvidenceContradiction,
  EvidenceItem,
  ExecutionTask,
  RealityMetricTracking,
  SavedSimulationRun,
} from '../../types/kairos';
import { exportDecisionCsv, exportDecisionJson, exportDecisionPdf } from '../../utils/reportExport';

interface DecisionArchiveViewProps {
  decisions: Decision[];
  evidence?: EvidenceItem[];
  contradictions?: EvidenceContradiction[];
  councilRun?: CouncilRun | null;
  simulationRuns?: SavedSimulationRun[];
  tasks?: ExecutionTask[];
  realityMetrics?: RealityMetricTracking[];
  onSelectDecision: (d: Decision) => void;
  onNavigateToDecisionLab: () => void;
}

export const DecisionArchiveView: React.FC<DecisionArchiveViewProps> = ({
  decisions,
  evidence = [],
  contradictions = [],
  councilRun = null,
  simulationRuns = [],
  tasks = [],
  realityMetrics = [],
  onSelectDecision,
  onNavigateToDecisionLab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredDecisions = decisions.filter((d) => {
    const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchesQuery =
      q === '' ||
      d.title.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q) ||
      d.industry.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const downloadJson = (payload: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const buildArchiveBundle = (dec: Decision) => ({
    decision: dec,
    evidence: evidence.filter((e) => e.associatedDecisionId === dec.id),
    contradictions: contradictions.filter((c) => c.decisionId === dec.id),
    councilRun: councilRun?.decisionId === dec.id ? councilRun : null,
    simulationRuns: simulationRuns.filter((s) => s.decisionId === dec.id),
    approvals: [],
    tasks: tasks.filter((t) => t.decisionId === dec.id),
    realityMetrics: realityMetrics.filter((r) => r.decisionId === dec.id),
  });

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              DECISION ARCHIVE // IMMUTABLE LEDGER
            </span>
            <span className="mono text-xs text-[#777e80]">{decisions.length} HISTORICAL RECORDS</span>
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Historical Strategic Decisions & Post-Mortem Comparison
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Preserve complete lineage: original evidence at time of judgment, agent deliberation transcripts, financial sensitivity models, and eventual actual outcomes.
          </p>
        </div>

        <button
          onClick={() =>
            downloadJson(
              { exportedAt: new Date().toISOString(), decisions },
              `KAIROS_Strategic_Decision_Archive_${new Date().toISOString().split('T')[0]}.json`
            )
          }
          className="px-4 py-2 rounded bg-[#202326] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#c0a477] font-semibold text-xs tracking-wider transition-colors flex items-center space-x-1.5 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Complete Archive</span>
        </button>
      </div>

      {/* Search & Status Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#777e80]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter archived decisions by title, code, or domain..."
            className="w-full bg-[#202326] border border-[#e7e2d9]/15 rounded pl-9 pr-3 py-1.5 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'draft', 'investigating', 'recommended', 'approved', 'in_execution', 'monitored', 'archived'].map(
            (st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded mono text-[10px] uppercase transition-colors ${
                  statusFilter === st
                    ? 'bg-[#c0a477] text-[#111315] font-semibold'
                    : 'bg-[#202326] text-[#777e80] hover:text-[#e7e2d9] border border-[#e7e2d9]/10'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            )
          )}
        </div>
      </div>

      {/* Historical Decision Cards */}
      {filteredDecisions.length === 0 ? (
        <div className="p-10 rounded bg-[#202326] border border-[#e7e2d9]/10 text-center space-y-2">
          <Archive className="w-7 h-7 text-[#c0a477] mx-auto opacity-80" />
          <div className="text-sm font-semibold text-[#e7e2d9]">No Matching Decisions in Archive</div>
          <p className="text-xs text-[#777e80]">
            Adjust your status filter or search query to view decisions in this workspace.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDecisions.map((dec) => (
            <div
              key={dec.id}
              onClick={() => {
                onSelectDecision(dec);
                onNavigateToDecisionLab();
              }}
              className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 hover:border-[#c0a477]/40 transition-all cursor-pointer space-y-3 group"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono text-xs font-bold text-[#c0a477]">{dec.code}</span>
                    <span className="mono text-xs text-[#777e80]">•</span>
                    <span className="text-xs text-[#777e80]">{dec.organization}</span>
                    <span className="mono text-xs text-[#777e80]">•</span>
                    <span className="mono text-[10px] text-[#667f72] bg-[#667f72]/15 px-1.5 py-0.5 rounded uppercase">
                      {dec.status.replace('_', ' ')} v{dec.version}.0
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#e7e2d9] group-hover:text-[#c0a477] transition-colors">
                    {dec.title}
                  </h3>
                </div>

                <div className="flex items-center space-x-2 text-xs">
                  <div className="text-right mono mr-1">
                    <div className="text-[#c0a477] font-bold">
                      ${(dec.capitalAllocation / 1000000).toFixed(2)}M
                    </div>
                    <div className="text-[10px] text-[#777e80]">{dec.timeHorizonMonths} Mo Horizon</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportDecisionPdf(buildArchiveBundle(dec));
                    }}
                    className="p-1.5 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/30 text-[#c0a477]"
                    title="Export Board PDF Report"
                    aria-label={`Export ${dec.code} PDF report`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportDecisionCsv(buildArchiveBundle(dec));
                    }}
                    className="p-1.5 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#667f72]"
                    title="Export CSV Matrix"
                    aria-label={`Export ${dec.code} CSV`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportDecisionJson(buildArchiveBundle(dec));
                    }}
                    className="p-1.5 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-[#c0a477]"
                    title="Export Decision Package JSON"
                    aria-label={`Export ${dec.code} JSON`}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <ChevronRight className="w-4 h-4 text-[#777e80] group-hover:text-[#c0a477] group-hover:translate-x-1 transition-all" />
                </div>
              </div>

              <p className="text-xs text-[#777e80] leading-relaxed line-clamp-2">
                {dec.problemStatement}
              </p>

              <div className="flex items-center justify-between text-[11px] text-[#777e80] pt-2 border-t border-[#e7e2d9]/5">
                <span className="mono">OWNER: {dec.decisionOwner}</span>
                <span className="mono">INITIALIZED: {dec.createdAt.split('T')[0]}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
