/**
 * KAIROS v1.0 // Isolated Demo Sandbox Data Assembly
 * Global, multi-domain strategic showcase. Never writes to real tenant PostgreSQL tables.
 */

import {
  INITIAL_APPROVALS,
  INITIAL_COUNCIL_RUNS_BY_DECISION,
  INITIAL_DECISIONS,
  INITIAL_EVIDENCE,
  INITIAL_EXECUTION_TASKS,
  INITIAL_GRAPH_ENTITIES,
  INITIAL_GRAPH_RELATIONSHIPS,
  INITIAL_REALITY_METRICS,
} from '../data/seedData.ts';
import { getDefaultDependencyNetwork } from '../utils/dependencyEngine.ts';
import { calculateConfidenceScore, computeRealityObservationMetrics, detectContradictions } from '../utils/epistemic.ts';
import { deriveSimulationParamsForDecision, runScenarioAnalysis } from '../utils/simulationEngine.ts';
import type {
  AgentFinding,
  ApprovalRecord,
  CouncilRun,
  Decision,
  EvidenceContradiction,
  EvidenceDocumentRecord,
  EvidenceItem,
  ExecutionTask,
  NotificationItem,
  RealityMetricTracking,
  SavedSimulationRun,
} from '../types/kairos.ts';

function enrichCouncilRunForSandbox(raw: CouncilRun): CouncilRun {
  const stageByRole: Record<string, 'independent_analysis' | 'adversarial_challenge' | 'final_arbitration'> = {
    strategist: 'independent_analysis',
    researcher: 'independent_analysis',
    financial_analyst: 'independent_analysis',
    simulator: 'independent_analysis',
    risk_officer: 'independent_analysis',
    skeptic: 'adversarial_challenge',
    arbiter: 'final_arbitration',
  };

  const enrichedFindings: AgentFinding[] = raw.findings.map((f, idx) => ({
    ...f,
    stage: stageByRole[f.agentRole] || 'independent_analysis',
    confidenceRationale:
      f.confidenceRationale ||
      `Confidence ${f.confidence}% grounded in ${f.evidenceIds.length} cited evidence record(s) and explicit governance constraint checks.`,
    uncertainties: f.uncertainties?.length ? f.uncertainties : raw.unresolvedUncertainties.slice(0, 2),
    promptVersion: 'kairos-council-v2.0',
    tokenUsage: 1850 + idx * 140,
    estimatedCostUsd: Number((0.001 + idx * 0.0001).toFixed(4)),
    executionDurationMs: 580 + idx * 85,
  }));

  return {
    ...raw,
    sourceMode: 'demo_sandbox',
    promptVersion: 'kairos-council-v2.0',
    promptTokens: Math.round((raw.tokenUsage || 13500) * 0.7),
    outputTokens: Math.round((raw.tokenUsage || 13500) * 0.3),
    estimatedCostUsd: 0.0085,
    areasOfAgreement: raw.alternatives.slice(0, 1).flatMap((a) => a.pros).slice(0, 3),
    findings: enrichedFindings,
    orchestrationStages: [
      { stageNumber: 1, name: 'Decision Context & Constraints Preparation', status: 'completed', agents: ['orchestrator'], durationMs: 12, tokenUsage: 0 },
      { stageNumber: 2, name: 'Evidence Retrieval & Role-Scoped Context Slicing', status: 'completed', agents: ['orchestrator'], durationMs: 18, tokenUsage: 0 },
      { stageNumber: 3, name: 'Parallel Specialist Independent Analysis', status: 'completed', agents: ['strategist', 'researcher', 'financial_analyst', 'simulator', 'risk_officer'], durationMs: 1810, tokenUsage: 9200 },
      { stageNumber: 4, name: 'Cross-Agent Review & Divergence Aggregation', status: 'completed', agents: ['orchestrator'], durationMs: 14, tokenUsage: 0 },
      { stageNumber: 5, name: 'Adversarial Red Team Challenge', status: 'completed', agents: ['skeptic'], durationMs: 890, tokenUsage: 2540 },
      { stageNumber: 6, name: 'Reassessment & Evidence Tension Mapping', status: 'completed', agents: ['orchestrator'], durationMs: 16, tokenUsage: 0 },
      { stageNumber: 7, name: 'Final Arbiter Synthesis & Binding Governance', status: 'completed', agents: ['arbiter'], durationMs: 1020, tokenUsage: 2680 },
    ],
  };
}

export function buildDemoSandboxBundle() {
  const decisions: Decision[] = INITIAL_DECISIONS.map((d) => ({ ...d, isDemo: true }));

  const demoEvidenceDeps: Record<string, string[]> = {
    'evi-ai-02': ['evi-ai-03'],
    'evi-ai-04': ['evi-ai-03'],
    'evi-bio-03': ['evi-bio-01'],
  };
  const demoSubcategories: Record<string, EvidenceItem['claimSubcategory']> = {
    'evi-ai-01': 'independently_verified_fact',
    'evi-ai-02': 'independently_verified_fact',
    'evi-ai-03': 'management_assumption',
    'evi-ai-04': 'testable_hypothesis',
    'evi-ai-05': 'independently_verified_fact',
    'evi-en-01': 'independently_verified_fact',
    'evi-en-02': 'independently_verified_fact',
    'evi-en-03': 'independently_verified_fact',
    'evi-bio-01': 'management_assumption',
    'evi-bio-02': 'independently_verified_fact',
    'evi-bio-03': 'testable_hypothesis',
  };
  const demoPages: Record<string, string> = {
    'evi-ai-01': 'Page 14 • Section 3.4',
    'evi-ai-02': 'Sheet: Cohort_NA_Q3 • Table 2',
    'evi-ai-03': 'Page 4 • GTM Counsel Notes',
    'evi-ai-04': 'Draft Annex IV • Clause 11',
    'evi-ai-05': 'Page 2 • Enterprise RFP Matrix',
    'evi-en-01': 'Schedules A & B • PPA Floor',
    'evi-en-02': 'Award Letter • Clause 6',
    'evi-en-03': 'Lab Report • Cycle Audit 4.2',
    'evi-bio-01': 'DataRoom CIM • Adj EBITDA Tab',
    'evi-bio-02': 'QA Report • Proficiency Sample',
    'evi-bio-03': 'Counsel Memo • Section 2',
  };

  const evidence: EvidenceItem[] = INITIAL_EVIDENCE.map((e) => {
    const dependsOnEvidenceIds = demoEvidenceDeps[e.id] || [];
    const factors = calculateConfidenceScore(
      {
        sourceType: e.sourceType,
        publicationDate: e.publicationDate,
        freshnessPolicyDays: 180,
        verificationStatus: e.verificationStatus,
        dependsOnEvidenceIds,
      },
      0,
      new Date('2026-11-12T00:00:00Z'),
      e.verificationStatus === 'verified' ? 93 : e.verificationStatus === 'provisional' ? 68 : 48
    );
    return {
      ...e,
      claimSubcategory: demoSubcategories[e.id] || 'documented_fact',
      pageReference: demoPages[e.id],
      sourceLimitation:
        e.id === 'evi-ai-03'
          ? 'Advisory estimate; assumes German DACH procurement clears works-council audit in 6.5 months.'
          : e.id === 'evi-ai-04'
          ? 'EU AI Act harmonized Annex tables remain pending formal European standardization publication.'
          : e.id === 'evi-bio-01'
          ? 'Seller-adjusted margin excludes cold-chain reagent scrap observed during independent QA testing.'
          : e.id === 'evi-bio-03'
          ? 'Unverified regulatory reciprocity hypothesis lacking written ANVISA confirmation.'
          : undefined,
      lastVerifiedAt: e.verificationStatus === 'verified' ? '2026-11-05T09:30:00Z' : null,
      freshnessPolicyDays: 180,
      dependsOnEvidenceIds,
      confidenceFactors: factors,
      extractionModel: 'kairos-demo-curated',
      extractionSourceMode: 'manual',
      extractionPromptVersion: 'kairos-extract-v2.0',
      isDemo: true,
    };
  });

  const evidenceDocuments: EvidenceDocumentRecord[] = [
    {
      id: 'demo-doc-1',
      decisionId: 'dec-global-ai-platform',
      fileName: 'Forrester_AI_Governance_NA_EU_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 1842300,
      fileHash: 'demo-sha256-forrester-aigov-2026',
      extractedText: 'North American and EU regulated enterprises expanded dedicated AI governance budgets by 31.2% YoY...',
      extractionStatus: 'completed',
      pageCount: 28,
      extractedClaimsCount: 1,
      duplicateDetected: false,
      uploadedByUid: 'demo-sandbox',
      createdAt: '2026-11-01T09:15:00Z',
    },
    {
      id: 'demo-doc-2',
      decisionId: 'dec-global-ai-platform',
      fileName: 'Meridian_US_Pilot_Cohort_Q3_2026.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileSize: 412890,
      fileHash: 'demo-sha256-meridian-pilot-q3',
      extractedText: '[Sheet: Cohort_NA_Q3] US enterprise pilot cohorts achieved 12.6-month CAC payback...',
      extractionStatus: 'completed',
      pageCount: 3,
      extractedClaimsCount: 1,
      duplicateDetected: false,
      uploadedByUid: 'demo-sandbox',
      createdAt: '2026-11-02T11:40:00Z',
    },
    {
      id: 'demo-doc-3',
      decisionId: 'dec-emea-clean-energy',
      fileName: 'NordGrid_Executed_PPA_Schedule_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 1290400,
      fileHash: 'demo-sha256-nordgrid-ppa-2026',
      extractedText: 'Signed take-or-pay grid-balancing offtake contracts cover 180 MWh (75% of Year-1 output)...',
      extractionStatus: 'completed',
      pageCount: 19,
      extractedClaimsCount: 1,
      duplicateDetected: false,
      uploadedByUid: 'demo-sandbox',
      createdAt: '2026-11-03T10:20:00Z',
    },
    {
      id: 'demo-doc-4',
      decisionId: 'dec-latam-healthtech',
      fileName: 'Clinical_QA_PreDiligence_Sample_Oct26.pdf',
      mimeType: 'application/pdf',
      fileSize: 940200,
      fileHash: 'demo-sha256-bionova-qa-oct26',
      extractedText: 'Preliminary split-sample testing revealed 96.4% sensitivity and 48% gross margin after reagent scrap...',
      extractionStatus: 'completed',
      pageCount: 14,
      extractedClaimsCount: 1,
      duplicateDetected: false,
      uploadedByUid: 'demo-sandbox',
      createdAt: '2026-11-08T16:10:00Z',
    },
  ];

  // Detect contradictions across all seeded showcase decisions
  const contradictions: EvidenceContradiction[] = decisions.flatMap((d) =>
    detectContradictions(evidence, d.id, new Date('2026-11-12T00:00:00Z')).map((c, idx) => ({
      ...c,
      id: `demo-contr-${d.id}-${idx + 1}`,
      createdAt: '2026-11-10T10:00:00Z',
    }))
  );

  // Build per-decision Council Runs with distinct verdicts
  const councilRunsByDecision: Record<string, CouncilRun> = {};
  for (const dec of decisions) {
    const rawRun = INITIAL_COUNCIL_RUNS_BY_DECISION[dec.id];
    if (rawRun) {
      councilRunsByDecision[dec.id] = enrichCouncilRunForSandbox(rawRun);
    }
  }
  const councilRun = councilRunsByDecision[decisions[0].id];

  // Build per-decision precomputed Monte Carlo simulation runs
  const simulationRuns: SavedSimulationRun[] = decisions.map((dec) => {
    const derivedParams = deriveSimulationParamsForDecision(dec, []);
    const simOutput = runScenarioAnalysis(derivedParams, 'Base Case');
    return {
      id: `demo-sim-base-${dec.id}`,
      decisionId: dec.id,
      scenarioName: 'Base Case',
      seed: derivedParams.seed ?? 101,
      iterations: derivedParams.iterations ?? 1000,
      modelVersion: simOutput.modelVersion || 'kairos-quant-v1.1',
      params: derivedParams,
      correlations: derivedParams.correlations || { growthCac: 0.25, growthOpex: 0.35, cacOpex: 0.2 },
      distributions: derivedParams.distributions || { growth: 'normal', cac: 'lognormal', opex: 'triangular' },
      output: simOutput,
      createdByEmail: 'demo@kairos-sandbox.local',
      createdAt: '2026-11-10T14:10:00Z',
    };
  });

  const realityMetrics: RealityMetricTracking[] = INITIAL_REALITY_METRICS.map((r) => {
    const computed = computeRealityObservationMetrics(r.predictedValue, r.actualValue);
    return {
      ...r,
      absoluteError: computed.absoluteError,
      variancePct: computed.variancePct,
      forecastBias: computed.forecastBias,
      reportingPeriod: 'Monthly',
      source: 'Internal Telemetry',
      verificationStatus: 'verified',
      rootCauseCategory: r.metricName.includes('Pipeline') ? 'competitor_response' : 'market_conditions',
    };
  });

  const tasks: ExecutionTask[] = INITIAL_EXECUTION_TASKS.map((t) => ({
    ...t,
    comments: [],
    statusHistory: [
      {
        id: `hist-${t.id}-init`,
        previousStage: 'planned',
        newStage: t.stage,
        previousProgress: 0,
        newProgress: t.progressPercentage,
        note: 'Initialized milestone from strategic dossier directive',
        changedByEmail: 'strategy@kairos-sandbox.local',
        changedAt: '2026-11-10T14:45:00Z',
      },
    ],
    completionEvidence: t.stage === 'completed' ? 'Verified completion record logged.' : '',
  }));

  const approvals: ApprovalRecord[] = INITIAL_APPROVALS.map((a) => ({
    ...a,
    decisionVersion: 2,
    quorumRequired: 1,
    votes: [
      {
        voterUid: 'demo-chair',
        voterEmail: 'chair@nordgrid.example',
        voterName: a.approverName,
        voterRole: 'executive',
        vote: 'approve',
        comment: a.executiveMemo,
        conditions: a.conditionsImposed,
        signature: a.digitalSignature,
        votedAt: a.approvedAt,
      },
    ],
  }));

  const notifications: NotificationItem[] = [
    {
      id: 'demo-notif-1',
      type: 'alert',
      title: 'DACH ENTERPRISE PIPELINE VARIANCE (-40.0%)',
      description: 'Reality Monitor detected VantaCore competitor bundling delay in DEC-2026-104.',
      relatedEntityType: 'decision',
      relatedEntityId: 'dec-global-ai-platform',
      isRead: false,
      createdAt: '2026-11-10T15:10:00Z',
    },
    {
      id: 'demo-notif-2',
      type: 'warning',
      title: 'CLINICAL ASSAY CONCORDANCE HOLD (DEC-2026-089)',
      description: 'Agent Council issued Defer pending evidence (58%) on BioNova Lab M&A.',
      relatedEntityType: 'decision',
      relatedEntityId: 'dec-latam-healthtech',
      isRead: false,
      createdAt: '2026-11-09T10:15:00Z',
    },
    {
      id: 'demo-notif-3',
      type: 'success',
      title: 'COUNCIL APPROVED: EMEA GRID BATTERY EXPANSION (91%)',
      description: 'Proceed verdict backed by notarized TenneT/Amprion offtake PPAs.',
      relatedEntityType: 'council',
      relatedEntityId: 'dec-emea-clean-energy',
      isRead: false,
      createdAt: '2026-11-04T11:30:00Z',
    },
  ];

  return {
    decisions,
    evidence,
    evidenceDocuments,
    contradictions,
    graphEntities: INITIAL_GRAPH_ENTITIES,
    graphRelationships: INITIAL_GRAPH_RELATIONSHIPS,
    councilRun,
    councilRunsByDecision,
    simulationRuns,
    dependencyNetwork: getDefaultDependencyNetwork(),
    tasks,
    realityMetrics,
    approvals,
    notifications,
  };
}
