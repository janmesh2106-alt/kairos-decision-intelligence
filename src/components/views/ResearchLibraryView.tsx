/**
 * KAIROS v1.0 // Research & Epistemic Evidence Library
 * Multi-format upload (PDF/DOCX/XLSX/CSV/TXT/MD/JSON), Gemini 4 claim extraction,
 * provenance & grounding, 6-factor confidence, dependency concentration & contradiction resolution
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Sparkles,
  AlertTriangle,
  FileUp,
  Clock,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  FileText,
  Link2,
  Quote,
  Trash2,
} from 'lucide-react';
import { analyzeEvidenceDependencies } from '../../utils/epistemic';
import type {
  ClaimSubcategory,
  Decision,
  EvidenceContradiction,
  EvidenceDocumentRecord,
  EvidenceItem,
} from '../../types/kairos';

interface ResearchLibraryViewProps {
  decision: Decision | null;
  evidence: EvidenceItem[];
  documents: EvidenceDocumentRecord[];
  contradictions: EvidenceContradiction[];
  isAuthenticated: boolean;
  onAddEvidence: (item: Partial<EvidenceItem>) => Promise<void>;
  onExtractFromText: (rawText: string, docName: string) => Promise<void>;
  onUploadDocument: (file: File) => Promise<void>;
  onDeleteDocument?: (docId: string) => Promise<void>;
  onVerifyEvidence: (id: string, status: EvidenceItem['verificationStatus']) => Promise<void>;
  onUpdateDependencies?: (id: string, dependsOnEvidenceIds: string[]) => Promise<void>;
  onScanContradictions: () => Promise<void>;
  onResolveContradiction: (
    id: string,
    status: EvidenceContradiction['resolutionStatus'],
    note: string
  ) => Promise<void>;
}

const SUBCATEGORY_LABELS: Record<ClaimSubcategory, string> = {
  independently_verified_fact: 'VERIFIED FACT',
  documented_fact: 'DOCUMENTED FACT',
  unverified_assertion: 'UNVERIFIED ASSERTION',
  management_assumption: 'MGMT ASSUMPTION',
  testable_hypothesis: 'TESTABLE HYPOTHESIS',
  strategic_recommendation: 'STRATEGIC REC',
};

export const ResearchLibraryView: React.FC<ResearchLibraryViewProps> = ({
  decision,
  evidence,
  documents,
  contradictions,
  isAuthenticated,
  onExtractFromText,
  onUploadDocument,
  onDeleteDocument,
  onVerifyEvidence,
  onUpdateDependencies,
  onScanContradictions,
  onResolveContradiction,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEpistemic, setSelectedEpistemic] = useState<string>('all');
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [showDocHistory, setShowDocHistory] = useState<boolean>(true);
  const [rawText, setRawText] = useState<string>('');
  const [documentName, setDocumentName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [expandedConfidenceId, setExpandedConfidenceId] = useState<string | null>(null);
  const [editingDepsId, setEditingDepsId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState<string>('');
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scopedEvidence = useMemo(
    () => (decision ? evidence.filter((item) => item.associatedDecisionId === decision.id) : evidence),
    [decision, evidence]
  );

  const filteredEvidence = useMemo(() => {
    return scopedEvidence.filter((item) => {
      const matchesEpistemic = selectedEpistemic === 'all' || item.epistemicType === selectedEpistemic;
      const q = searchQuery.toLowerCase();
      const matchesQuery =
        q === '' ||
        item.title.toLowerCase().includes(q) ||
        item.extractedClaim.toLowerCase().includes(q) ||
        item.sourceDocument.toLowerCase().includes(q) ||
        (item.supportingPassage || '').toLowerCase().includes(q);
      return matchesEpistemic && matchesQuery;
    });
  }, [scopedEvidence, selectedEpistemic, searchQuery]);

  const dependencyGraph = useMemo(() => analyzeEvidenceDependencies(scopedEvidence), [scopedEvidence]);

  const decisionDocuments = useMemo(
    () => (decision ? documents.filter((d) => !d.decisionId || d.decisionId === decision.id) : documents),
    [decision, documents]
  );

  const decisionContradictions = useMemo(
    () => (decision ? contradictions.filter((c) => c.decisionId === decision.id) : contradictions),
    [decision, contradictions]
  );

  const evidenceMap = useMemo(() => new Map(evidence.map((e) => [e.id, e])), [evidence]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim()) return;
    setIsProcessing(true);
    try {
      await onExtractFromText(rawText.trim(), documentName.trim() || 'Uploaded Research Brief');
      setRawText('');
      setDocumentName('');
      setIsIngesting(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessing(true);
    try {
      await onUploadDocument(file);
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  const handleToggleDependency = async (item: EvidenceItem, targetId: string) => {
    if (!onUpdateDependencies) return;
    const current = new Set(item.dependsOnEvidenceIds || []);
    if (current.has(targetId)) {
      current.delete(targetId);
    } else {
      current.add(targetId);
    }
    await onUpdateDependencies(item.id, [...current]);
  };

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              EPISTEMIC INTELLIGENCE LIBRARY
            </span>
            <span className="mono text-xs text-[#777e80]">
              {decision ? decision.code : 'WORKSPACE POOL'} • {decisionDocuments.length} DOCUMENTS • {scopedEvidence.length} CLAIMS
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Document Ingestion, Epistemic Claims & Contradiction Ledger
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Upload PDF, DOCX, XLSX, CSV, or Markdown research documents. Claims are classified into FACT, ASSUMPTION, HYPOTHESIS, or RECOMMENDATION with verbatim passage grounding, 6-factor confidence, dependency concentration detection, and cross-claim contradiction analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,.json"
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing || !decision}
            className="px-4 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c0a477]/40 text-[#c0a477] font-semibold text-xs flex items-center space-x-1.5 disabled:opacity-50"
          >
            <FileUp className="w-4 h-4" />
            <span>{isProcessing ? 'PARSING FILE...' : 'Upload PDF / DOCX / XLSX / CSV'}</span>
          </button>

          <button
            onClick={() => setIsIngesting(!isIngesting)}
            className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wider transition-colors flex items-center space-x-1.5"
          >
            <Upload className="w-4 h-4" />
            <span>Paste Research Excerpt</span>
          </button>
        </div>
      </div>

      {/* Paste Ingestion Drawer */}
      {isIngesting && (
        <form onSubmit={handleIngest} className="p-5 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-[#c0a477]" />
              <span className="text-xs font-mono uppercase text-[#c0a477]">
                GEMINI CLAIM EXTRACTION & EPISTEMIC TAGGER
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsIngesting(false)}
              className="text-xs text-[#777e80] hover:text-[#e7e2d9]"
            >
              Cancel
            </button>
          </div>
          <div className="space-y-3">
            <input
              type="text"
              value={documentName}
              onChange={(e) => setDocumentName(e.target.value)}
              placeholder="Source Document Name (e.g. Market_Intelligence_Brief_2026.pdf)"
              className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
            />
            <textarea
              required
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste research excerpt, interview transcript, or earnings notes..."
              className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477] resize-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isProcessing || !rawText.trim()}
              className="px-4 py-1.5 rounded bg-[#c0a477] text-[#111315] text-xs font-semibold disabled:opacity-50"
            >
              {isProcessing ? 'EXTRACTING...' : 'Extract & Classify Claims'}
            </button>
          </div>
        </form>
      )}

      {/* Document Ingestion History & Evidence Dependency Concentration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Document Processing History */}
        <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <FileText className="w-4 h-4 text-[#c0a477]" />
              <span className="mono text-xs font-semibold uppercase text-[#e7e2d9]">
                DOCUMENT INGESTION HISTORY ({decisionDocuments.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowDocHistory(!showDocHistory)}
              className="mono text-[10px] text-[#777e80] hover:text-[#e7e2d9]"
            >
              {showDocHistory ? 'Hide' : 'Show'}
            </button>
          </div>

          {showDocHistory && (
            decisionDocuments.length === 0 ? (
              <div className="text-xs text-[#777e80] bg-[#111315] p-3 rounded">
                No uploaded document files recorded yet in this scope.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {decisionDocuments.map((doc) => (
                  <div key={doc.id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#e7e2d9] truncate">{doc.fileName}</span>
                      <div className="flex items-center space-x-2 shrink-0">
                        <span
                          className={`mono text-[10px] px-1.5 py-0.5 rounded uppercase ${
                            doc.extractionStatus === 'completed'
                              ? 'bg-[#667f72]/20 text-[#667f72]'
                              : 'bg-[#c85a5a]/20 text-[#c85a5a]'
                          }`}
                        >
                          {doc.extractionStatus}
                        </span>
                        {isAuthenticated && onDeleteDocument && (
                          confirmDeleteDocId === doc.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteDocument(doc.id);
                                setConfirmDeleteDocId(null);
                              }}
                              className="mono text-[10px] px-1.5 py-0.5 rounded bg-[#c85a5a] text-[#111315] font-semibold"
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDocId(doc.id)}
                              className="p-1 rounded text-[#777e80] hover:text-[#c85a5a]"
                              title={`Delete ${doc.fileName}`}
                              aria-label={`Delete ${doc.fileName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] mono text-[#777e80]">
                      <span>{Math.max(1, Math.round(doc.fileSize / 1024))} KB</span>
                      {doc.pageCount ? <span>• {doc.pageCount} pages/sheets</span> : null}
                      <span>• {doc.extractedClaimsCount ?? 0} claims</span>
                      {doc.duplicateDetected && <span className="text-[#c0a477]">• DUPLICATE HASH</span>}
                      <span>• {doc.createdAt.slice(0, 10)}</span>
                    </div>
                    {doc.errorMessage && (
                      <div className="text-[11px] text-[#c85a5a] bg-[#c85a5a]/10 px-2 py-1 rounded">
                        {doc.errorMessage}
                      </div>
                    )}
                  </div>
                ))}
                <div className="text-[10px] mono text-[#777e80] pt-1">
                  Policy: 10 MB upload cap • SVG/macro files blocked • Tenant-isolated retention with audit deletion.
                </div>
              </div>
            )
          )}
        </div>

        {/* Evidence Dependency Chain & Single-Point Concentration Inspector */}
        <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Link2 className="w-4 h-4 text-[#c0a477]" />
              <span className="mono text-xs font-semibold uppercase text-[#e7e2d9]">
                EVIDENCE DEPENDENCY CHAIN ({dependencyGraph.edges.length} LINKS)
              </span>
            </div>
            <span className="mono text-[10px] text-[#777e80]">
              UNGROUNDED: {dependencyGraph.ungroundedClaimIds.length}
            </span>
          </div>

          {dependencyGraph.cycles.length > 0 && (
            <div className="p-2.5 rounded bg-[#c85a5a]/15 border border-[#c85a5a]/40 text-[11px] text-[#e7e2d9]">
              Circular evidence dependency detected across {dependencyGraph.cycles[0].join(' → ')}. Break cycle to ensure epistemic soundness.
            </div>
          )}

          {dependencyGraph.concentrations.length > 0 ? (
            <div className="space-y-2">
              {dependencyGraph.concentrations.map((conc) => (
                <div
                  key={conc.assumptionId}
                  className={`p-3 rounded border text-xs space-y-1 ${
                    conc.riskLevel === 'critical'
                      ? 'bg-[#c85a5a]/10 border-[#c85a5a]/40'
                      : 'bg-[#c0a477]/10 border-[#c0a477]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[10px] uppercase font-bold text-[#c0a477]">
                      {conc.riskLevel} CONCENTRATION • {conc.dependentCount} DEPENDENTS
                    </span>
                    <span className="mono text-[10px] uppercase text-[#e7e2d9]">
                      {conc.epistemicType} • {conc.verificationStatus}
                    </span>
                  </div>
                  <div className="font-semibold text-[#e7e2d9]">{conc.assumptionTitle}</div>
                  <div className="text-[11px] text-[#777e80]">
                    Relied on by: {conc.dependentTitles.slice(0, 3).join('; ')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#777e80] bg-[#111315] p-3 rounded">
              No single-point unverified assumption concentrations flagged ({dependencyGraph.edges.length} directed claim link(s) tracked).
            </div>
          )}
        </div>
      </div>

      {/* Contradiction Detection Ledger */}
      <div className="p-5 rounded bg-[#202326] border border-[#c85a5a]/30 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <ShieldAlert className="w-4 h-4 text-[#c85a5a]" />
            <span className="mono text-xs font-semibold uppercase text-[#e7e2d9]">
              EPISTEMIC CONTRADICTION TRACKER ({decisionContradictions.length})
            </span>
          </div>
          {isAuthenticated && decision && (
            <button
              onClick={onScanContradictions}
              className="px-3 py-1 rounded bg-[#111315] hover:bg-[#292d30] border border-[#c85a5a]/30 text-[11px] mono text-[#c85a5a]"
            >
              Re-Scan Contradictions
            </button>
          )}
        </div>

        {decisionContradictions.length === 0 ? (
          <div className="text-xs text-[#777e80] bg-[#111315] p-3 rounded">
            No contradictions detected across claims in this scope.
          </div>
        ) : (
          <div className="space-y-3">
            {decisionContradictions.map((c) => {
              const claimA = evidenceMap.get(c.claimAId);
              const claimB = evidenceMap.get(c.claimBId);
              const claimATitle = c.claimATitle || claimA?.title || c.claimAId;
              const claimBTitle = c.claimBTitle || claimB?.title || c.claimBId;
              const claimAClaim = c.claimAClaim || claimA?.extractedClaim;
              const claimBClaim = c.claimBClaim || claimB?.extractedClaim;
              const claimASource = c.claimASource || claimA?.sourceDocument;
              const claimBSource = c.claimBSource || claimB?.sourceDocument;

              return (
                <div key={c.id} className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`mono text-[10px] px-2 py-0.5 rounded uppercase font-semibold ${
                          c.resolutionStatus === 'resolved'
                            ? 'bg-[#667f72]/20 text-[#667f72]'
                            : c.resolutionStatus === 'qualified'
                            ? 'bg-[#c0a477]/20 text-[#c0a477]'
                            : 'bg-[#c85a5a]/20 text-[#c85a5a]'
                        }`}
                      >
                        {c.resolutionStatus} • {c.severity}
                      </span>
                      <span className="font-semibold text-[#e7e2d9]">{c.metricOrTopic}</span>
                    </div>

                    {isAuthenticated && (
                      <button
                        onClick={() => {
                          setResolvingId(resolvingId === c.id ? null : c.id);
                          setResolutionNote(c.resolutionNote || '');
                        }}
                        className="mono text-[10px] text-[#c0a477] hover:underline"
                      >
                        {c.resolutionStatus === 'unresolved' ? 'Resolve / Qualify' : 'Update Resolution'}
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-[#777e80]">{c.description}</p>

                  {/* Side-by-Side Claim A vs Claim B Comparison */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-2.5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-1">
                      <div className="mono text-[10px] text-[#c0a477] uppercase">CLAIM A • {claimATitle}</div>
                      {claimAClaim && <div className="text-[11px] text-[#e7e2d9]">"{claimAClaim}"</div>}
                      {claimASource && <div className="mono text-[10px] text-[#777e80]">Source: {claimASource}</div>}
                    </div>
                    <div className="p-2.5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-1">
                      <div className="mono text-[10px] text-[#c85a5a] uppercase">CLAIM B • {claimBTitle}</div>
                      {claimBClaim && <div className="text-[11px] text-[#e7e2d9]">"{claimBClaim}"</div>}
                      {claimBSource && <div className="mono text-[10px] text-[#777e80]">Source: {claimBSource}</div>}
                    </div>
                  </div>

                  {c.resolutionNote && (
                    <div className="text-[11px] text-[#667f72] bg-[#202326] px-2.5 py-1.5 rounded">
                      Resolution Note: {c.resolutionNote}
                    </div>
                  )}

                  {resolvingId === c.id && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#e7e2d9]/10">
                      <input
                        type="text"
                        value={resolutionNote}
                        onChange={(e) => setResolutionNote(e.target.value)}
                        placeholder="Explain resolution, evidence preference, or boundary qualification..."
                        className="flex-1 bg-[#202326] border border-[#e7e2d9]/15 rounded px-2.5 py-1 text-xs text-[#e7e2d9]"
                      />
                      <button
                        onClick={async () => {
                          await onResolveContradiction(c.id, 'qualified', resolutionNote || 'Qualified in boundary review.');
                          setResolvingId(null);
                        }}
                        className="px-3 py-1 rounded bg-[#c0a477] text-[#111315] font-semibold text-[11px]"
                      >
                        Mark Qualified
                      </button>
                      <button
                        onClick={async () => {
                          await onResolveContradiction(c.id, 'resolved', resolutionNote || 'Resolved against primary evidence.');
                          setResolvingId(null);
                        }}
                        className="px-3 py-1 rounded bg-[#667f72] text-[#111315] font-semibold text-[11px]"
                      >
                        Mark Resolved
                      </button>
                      {c.resolutionStatus !== 'unresolved' && (
                        <button
                          onClick={async () => {
                            await onResolveContradiction(c.id, 'unresolved', resolutionNote || 'Reopened for further verification.');
                            setResolvingId(null);
                          }}
                          className="px-3 py-1 rounded bg-[#202326] border border-[#c85a5a]/40 text-[#c85a5a] font-semibold text-[11px]"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#777e80]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search claims, passages, documents, or reliable sources..."
            className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded pl-9 pr-3 py-1.5 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
          />
        </div>

        <div className="flex items-center flex-wrap gap-1 text-xs">
          {['all', 'FACT', 'ASSUMPTION', 'HYPOTHESIS', 'RECOMMENDATION'].map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedEpistemic(cat)}
              className={`px-3 py-1 rounded mono text-[10px] uppercase transition-colors ${
                selectedEpistemic === cat
                  ? 'bg-[#c0a477] text-[#111315] font-semibold'
                  : 'bg-[#111315] text-[#777e80] hover:text-[#e7e2d9] border border-[#e7e2d9]/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Evidence Cards */}
      {filteredEvidence.length === 0 ? (
        <div className="p-8 rounded bg-[#202326] border border-[#e7e2d9]/10 text-center space-y-2">
          <FileText className="w-7 h-7 text-[#c0a477] mx-auto opacity-80" />
          <div className="text-sm font-semibold text-[#e7e2d9]">
            {scopedEvidence.length === 0 ? 'No Evidence Claims Attached Yet' : 'No Claims Match Current Filters'}
          </div>
          <p className="text-xs text-[#777e80] max-w-lg mx-auto">
            {scopedEvidence.length === 0
              ? 'Upload a PDF, DOCX, XLSX, or CSV document or paste a research excerpt to extract grounded epistemic claims.'
              : 'Reset your search query or epistemic classification filter to view attached claims.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredEvidence.map((item) => {
          const isExpanded = expandedConfidenceId === item.id;
          const isEditingDeps = editingDepsId === item.id;
          const depTargets = (item.dependsOnEvidenceIds || [])
            .map((id) => evidenceMap.get(id))
            .filter(Boolean) as EvidenceItem[];
          const candidateDeps = scopedEvidence.filter((other) => other.id !== item.id);

          return (
            <div key={item.id} className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`mono text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                      item.epistemicType === 'FACT'
                        ? 'bg-[#667f72]/20 text-[#667f72] border border-[#667f72]/30'
                        : item.epistemicType === 'ASSUMPTION'
                        ? 'bg-[#c0a477]/20 text-[#c0a477] border border-[#c0a477]/30'
                        : item.epistemicType === 'HYPOTHESIS'
                        ? 'bg-[#777e80]/20 text-[#777e80] border border-[#777e80]/30'
                        : 'bg-[#e7e2d9]/20 text-[#e7e2d9] border border-[#e7e2d9]/30'
                    }`}
                  >
                    {item.epistemicType}
                  </span>
                  {item.claimSubcategory && (
                    <span className="mono text-[9px] px-1.5 py-0.5 rounded bg-[#111315] text-[#777e80] border border-[#e7e2d9]/10">
                      {SUBCATEGORY_LABELS[item.claimSubcategory]}
                    </span>
                  )}
                  {item.isStale ? (
                    <span className="mono text-[10px] px-1.5 py-0.5 rounded bg-[#c85a5a]/20 text-[#c85a5a] flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>STALE ({item.daysSincePublication}d)</span>
                    </span>
                  ) : (
                    <span className="mono text-[10px] text-[#667f72] flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>FRESH</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center space-x-2 text-[10px] mono">
                  <button
                    onClick={() => setExpandedConfidenceId(isExpanded ? null : item.id)}
                    className="text-[#c0a477] hover:underline flex items-center space-x-0.5"
                  >
                    <span>CONF: {item.confidenceScore}%</span>
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                  <span className="text-[#777e80]">•</span>
                  <span
                    className={`uppercase ${
                      item.verificationStatus === 'verified'
                        ? 'text-[#667f72]'
                        : item.verificationStatus === 'disputed'
                        ? 'text-[#c85a5a]'
                        : 'text-[#c0a477]'
                    }`}
                  >
                    {item.verificationStatus}
                  </span>
                </div>
              </div>

              <h3 className="text-xs font-bold text-[#e7e2d9]">{item.title}</h3>

              <div className="text-xs text-[#e7e2d9] bg-[#111315] p-3 rounded border border-[#e7e2d9]/5 leading-relaxed">
                "{item.extractedClaim}"
              </div>

              {/* Supporting Passage & Page Anchor */}
              {item.supportingPassage && (
                <div className="p-2.5 rounded bg-[#111315]/70 border-l-2 border-[#c0a477]/50 text-[11px] text-[#777e80] space-y-1">
                  <div className="flex items-center justify-between mono text-[10px] text-[#c0a477]">
                    <span className="flex items-center space-x-1">
                      <Quote className="w-3 h-3" />
                      <span>VERBATIM PASSAGE</span>
                    </span>
                    {item.pageReference && <span>{item.pageReference}</span>}
                  </div>
                  <p className="italic leading-relaxed text-[#e7e2d9]/80">{item.supportingPassage}</p>
                </div>
              )}

              {/* Source Limitation Warning */}
              {item.sourceLimitation && (
                <div className="p-2.5 rounded bg-[#c0a477]/10 border border-[#c0a477]/30 text-[11px] text-[#e7e2d9]">
                  <span className="mono text-[10px] text-[#c0a477] uppercase font-semibold mr-1.5">
                    LIMITATION:
                  </span>
                  {item.sourceLimitation}
                </div>
              )}

              {isExpanded && item.confidenceFactors && (
                <div className="p-3 rounded bg-[#111315] border border-[#c0a477]/25 grid grid-cols-2 gap-2 text-[10px] mono">
                  <div className="text-[#777e80]">Source Credibility: {item.confidenceFactors.sourceCredibility}</div>
                  <div className="text-[#777e80]">Corroboration: {item.confidenceFactors.corroboration}</div>
                  <div className="text-[#777e80]">Recency Score: {item.confidenceFactors.recency}</div>
                  <div className="text-[#777e80]">
                    Extraction Grounding: {item.confidenceFactors.extractionReliability ?? 85}
                  </div>
                  <div className="text-[#777e80]">
                    Verification Delta: {item.confidenceFactors.verificationBonus >= 0 ? '+' : ''}
                    {item.confidenceFactors.verificationBonus}
                  </div>
                  <div className="text-[#c85a5a]">
                    Contradiction Penalty: -{item.confidenceFactors.contradictionPenalty}
                  </div>
                </div>
              )}

              {/* Dependencies & Provenance */}
              <div className="text-[11px] text-[#777e80] space-y-1 pt-2 border-t border-[#e7e2d9]/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="mono uppercase text-[10px]">Source: </span>
                    <span className="text-[#e7e2d9] font-medium">{item.sourceDocument}</span>
                    <span className="mono text-[10px] text-[#777e80] ml-2">({item.publicationDate})</span>
                  </div>
                  <span className="mono text-[10px] uppercase text-[#777e80]">
                    {item.sourceType.replace(/_/g, ' ')}
                  </span>
                </div>
                <div>
                  <span className="mono uppercase text-[10px]">Reliability: </span>
                  <span>{item.reliabilityExplanation}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] mono text-[#777e80] pt-0.5">
                  {item.extractionSourceMode && <span>MODE: {item.extractionSourceMode}</span>}
                  {item.extractionModel && <span>• MODEL: {item.extractionModel}</span>}
                  {item.extractionPromptVersion && <span>• {item.extractionPromptVersion}</span>}
                  {item.lastVerifiedAt && <span>• VERIFIED: {item.lastVerifiedAt.slice(0, 10)}</span>}
                  {item.reviewByDate && <span>• REVIEW BY: {item.reviewByDate}</span>}
                </div>
                {depTargets.length > 0 && (
                  <div className="text-[10px] mono text-[#c0a477] pt-0.5">
                    DEPENDS ON: {depTargets.map((d) => d.title).join(' • ')}
                  </div>
                )}
              </div>

              {isAuthenticated && (
                <div className="space-y-2 pt-2 border-t border-[#e7e2d9]/5 text-[10px] mono">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-[#777e80]">VERIFY:</span>
                      {(['verified', 'provisional', 'disputed'] as const).map((status) => (
                        <button
                          key={status}
                          onClick={() => onVerifyEvidence(item.id, status)}
                          className={`px-2 py-0.5 rounded uppercase border ${
                            item.verificationStatus === status
                              ? 'bg-[#c0a477]/20 border-[#c0a477] text-[#c0a477]'
                              : 'bg-[#111315] border-[#e7e2d9]/10 text-[#777e80] hover:text-[#e7e2d9]'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>

                    {onUpdateDependencies && candidateDeps.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditingDepsId(isEditingDeps ? null : item.id)}
                        className="text-[#c0a477] hover:underline uppercase"
                      >
                        {isEditingDeps ? 'Close Links' : `Link Deps (${item.dependsOnEvidenceIds?.length || 0})`}
                      </button>
                    )}
                  </div>

                  {isEditingDeps && onUpdateDependencies && (
                    <div className="p-2.5 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5">
                      <div className="text-[#777e80] uppercase">Select upstream claims this claim relies upon:</div>
                      {candidateDeps.map((cand) => {
                        const checked = (item.dependsOnEvidenceIds || []).includes(cand.id);
                        return (
                          <label key={cand.id} className="flex items-center space-x-2 text-[11px] text-[#e7e2d9] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDependency(item, cand.id)}
                              className="accent-[#c0a477]"
                            />
                            <span className="truncate">
                              [{cand.epistemicType}] {cand.title}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
};
