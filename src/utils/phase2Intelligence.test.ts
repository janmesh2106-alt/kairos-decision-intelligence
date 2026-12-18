import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import ExcelJS from 'exceljs';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { extractDocumentContent, validateUploadedFile } from './documentParser.ts';
import {
  analyzeEvidenceDependencies,
  calculateConfidenceScore,
  classifyClaimEpistemicState,
  DEFAULT_CATEGORY_FRESHNESS_DAYS,
  detectContradictions,
  evaluateFreshness,
  formatConfidenceExplanation,
  resolveFreshnessPolicyDays,
  verifyPassageGrounding,
} from './epistemic.ts';
import {
  COUNCIL_PROMPT_VERSION,
  EXTRACTION_PROMPT_VERSION,
  executeCouncilDeliberation,
  extractClaimsWithAI,
  type GenerateContentFn,
} from '../services/geminiOrchestrator.ts';
import { PolicyError } from '../db/repository.ts';
import type * as repoModule from '../db/repository.ts';
import type {
  CouncilRun,
  Decision,
  EvidenceContradiction,
  EvidenceDocumentRecord,
  EvidenceItem,
  SystemSettingsRecord,
  WorkspaceRole,
} from '../types/kairos.ts';

process.env.KAIROS_NO_LISTEN = '1';

const { createKairosApp } = await import('../../server.ts');

function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: 'dec-phase2',
    workspaceId: 501,
    code: 'DEC-2026-200',
    title: 'Singapore Regional Data Plane Rollout',
    problemStatement: 'Evaluate allocating $2.4M to establish a sovereign Singapore VPC cluster.',
    organization: 'Apex Global',
    industry: 'Cloud Infrastructure',
    geographicScope: 'Singapore',
    decisionOwner: 'analyst@acme.com',
    strategicObjective: 'Capture 10% APAC regulated enterprise workloads in 18 months.',
    capitalAllocation: 2400000,
    budget: 2600000,
    timeHorizonMonths: 18,
    riskTolerance: 'calculated',
    constraints: [
      { id: 'c1', type: 'regulatory', description: 'MAS TRM compliance certified prior to launch', isHardConstraint: true },
      { id: 'c2', type: 'budget', description: 'Initial Phase-1 capex capped at $1.4M', isHardConstraint: true },
    ],
    objectives: [{ id: 'o1', metric: 'ARR', targetValue: '$3.2M', priority: 'primary' }],
    successCriteria: ['Positive NPV at 10% discount rate'],
    status: 'investigating',
    version: 1,
    createdByUid: 'uid-analyst',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    tags: ['APAC'],
    ...overrides,
  };
}

function makeEvidence(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: 'ev-1',
    title: 'APAC Cloud Spending Growth',
    epistemicType: 'FACT',
    claimSubcategory: 'documented_fact',
    sourceType: 'market_research',
    sourceDocument: 'APAC_Market_2026.pdf',
    publicationDate: '2026-10-15',
    retrievalDate: '2026-11-15',
    extractedClaim: 'APAC regulated cloud spend grew 28% YoY in 2026.',
    supportingPassage: 'APAC regulated enterprise cloud infrastructure spend expanded by 28% YoY during 2026.',
    verificationStatus: 'provisional',
    confidenceScore: 80,
    reliabilityExplanation: 'Industry analyst brief.',
    associatedDecisionId: 'dec-phase2',
    dependsOnEvidenceIds: [],
    relatedEntityIds: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. DOCUMENT PARSER TESTS (XLSX, MD, CSV, MACRO REJECTION, EMPTY PDF)
// ---------------------------------------------------------------------------

test('Phase 2 Parser: extracts real XLSX multi-sheet workbooks with sheet markers and rejects macro-enabled files', async () => {
  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('UnitEconomics');
  s1.addRow(['Region', 'CAC_USD', 'Payback_Months']);
  s1.addRow(['Singapore', 1280, 13.2]);
  const s2 = wb.addWorksheet('Compliance');
  s2.addRow(['Regulator', 'Lead_Time_Days']);
  s2.addRow(['MAS', { formula: '90+30', result: 120 }]);

  const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
  const parsed = await extractDocumentContent(
    xlsxBuf,
    'APAC_Model_2026.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );

  assert.equal(parsed.ext, '.xlsx');
  assert.equal(parsed.pageCount, 2);
  assert.equal(parsed.isScannedOrEmpty, false);
  assert.match(parsed.text, /\[Sheet: UnitEconomics\]/);
  assert.match(parsed.text, /Singapore \| 1280 \| 13\.2/);
  assert.match(parsed.text, /\[Sheet: Compliance\]/);
  assert.match(parsed.text, /MAS \| 120/);

  // Macro-enabled .xlsm and .docm must be rejected cleanly
  assert.equal(validateUploadedFile('budget.xlsm', 'application/vnd.ms-excel.sheet.macroEnabled.12', 1024).valid, false);
  assert.equal(validateUploadedFile('memo.docm', 'application/octet-stream', 1024).valid, false);
  await assert.rejects(
    () => extractDocumentContent(Buffer.from('dummy'), 'legacy.xls', 'application/vnd.ms-excel'),
    /macro-enabled or legacy binary Office/i
  );

  // Markdown & CSV parsing
  const md = await extractDocumentContent(
    Buffer.from('# Executive Summary\nSingapore demand rose 24%.\n## Risk\nFX exposure remains material.'),
    'brief.md',
    'text/markdown'
  );
  assert.equal(md.pageCount, 2);
  assert.equal(md.isScannedOrEmpty, false);

  // Scanned/empty PDF detection (minimal valid empty PDF)
  const emptyPdf = Buffer.from(
    '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer << /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF',
    'utf8'
  );
  const parsedEmptyPdf = await extractDocumentContent(emptyPdf, 'scan.pdf', 'application/pdf');
  assert.equal(parsedEmptyPdf.isScannedOrEmpty, true);
  assert.match(parsedEmptyPdf.warning || '', /scanned or image-only/i);
});

// ---------------------------------------------------------------------------
// 2. EPISTEMIC ENGINE TESTS (GROUNDING, 6-FACTOR SCORE, FRESHNESS, DEPS, CONTRADICTIONS)
// ---------------------------------------------------------------------------

test('Phase 2 Epistemic: never auto-verifies AI claims, downgrades ungrounded FACTs, and scores 6 confidence factors', () => {
  const sourceExcerpt =
    '[Page 4] Singapore pilot cohort N=6 reached $185,000 average ARR with a 13.2-month CAC payback period.';

  // Grounded AI FACT -> downgraded to provisional + documented_fact (never auto-verified)
  const grounded = classifyClaimEpistemicState({
    epistemicType: 'FACT',
    verificationStatus: 'verified',
    extractedClaim: 'Singapore pilot achieved 13.2-month CAC payback.',
    supportingPassage: 'Singapore pilot cohort N=6 reached $185,000 average ARR with a 13.2-month CAC payback period.',
    sourceText: sourceExcerpt,
    isAiExtracted: true,
  });
  assert.equal(grounded.epistemicType, 'FACT');
  assert.equal(grounded.claimSubcategory, 'documented_fact');
  assert.equal(grounded.verificationStatus, 'provisional');
  assert.equal(grounded.extractionReliability >= 90, true);

  // Hallucinated/ungrounded AI FACT -> downgraded to ASSUMPTION + unverified_assertion + sourceLimitation
  const ungrounded = classifyClaimEpistemicState({
    epistemicType: 'FACT',
    verificationStatus: 'verified',
    extractedClaim: 'Tokyo enterprise ARR tripled to $9M overnight.',
    supportingPassage: 'Tokyo banks committed $9M guaranteed minimum commitments in Q1.',
    sourceText: sourceExcerpt,
    isAiExtracted: true,
  });
  assert.equal(ungrounded.epistemicType, 'ASSUMPTION');
  assert.equal(ungrounded.claimSubcategory, 'unverified_assertion');
  assert.equal(ungrounded.verificationStatus, 'unverified');
  assert.match(ungrounded.sourceLimitation || '', /could not be lexically verified/i);

  const groundingCheck = verifyPassageGrounding(sourceExcerpt, '13.2-month CAC payback period');
  assert.equal(groundingCheck.grounded, true);

  // 6-factor confidence scoring incorporates extractionReliability & reviewByDate expiration
  const highScore = calculateConfidenceScore(
    {
      sourceType: 'financial_report',
      publicationDate: '2026-12-01',
      freshnessPolicyDays: 120,
      verificationStatus: 'verified',
      dependsOnEvidenceIds: ['e1', 'e2'],
      reviewByDate: '2027-06-01',
    },
    0,
    new Date('2026-12-10T00:00:00Z'),
    96
  );
  const lowGroundingExpiredScore = calculateConfidenceScore(
    {
      sourceType: 'financial_report',
      publicationDate: '2026-12-01',
      freshnessPolicyDays: 120,
      verificationStatus: 'unverified',
      dependsOnEvidenceIds: [],
      reviewByDate: '2026-12-05',
    },
    1,
    new Date('2026-12-10T00:00:00Z'),
    32
  );
  assert.equal(highScore.computedScore > lowGroundingExpiredScore.computedScore + 25, true);
  assert.match(formatConfidenceExplanation(highScore), /grounding reliability 96\/100/i);

  // Category-specific freshness policy resolution + reviewByDate
  const policyDays = resolveFreshnessPolicyDays('internal_metric', null, 180, { internal_metric: 45 });
  assert.equal(policyDays, 45);
  assert.equal(
    resolveFreshnessPolicyDays('contract', null, null, null),
    DEFAULT_CATEGORY_FRESHNESS_DAYS.contract
  );
  const expiredReview = evaluateFreshness('2026-12-01', 180, new Date('2026-12-10'), '2026-12-08');
  assert.equal(expiredReview.reviewExpired, true);
  assert.equal(expiredReview.isStale, true);
});

test('Phase 2 Epistemic: detects stale-vs-fresh contradictions and dependency assumption concentrations / cycles', () => {
  const oldFact = makeEvidence({
    id: 'ev-old',
    title: 'Singapore Enterprise Churn Survey',
    publicationDate: '2025-05-01',
    freshnessPolicyDays: 180,
    extractedClaim: 'Singapore enterprise annual churn rate stands at 11% across legacy vendors.',
  });
  const freshFact = makeEvidence({
    id: 'ev-fresh',
    title: 'Singapore Enterprise Churn Q4 Benchmark',
    publicationDate: '2026-11-20',
    freshnessPolicyDays: 180,
    extractedClaim: 'Singapore enterprise annual churn rate improved to 4.5% across sovereign cloud cohorts.',
  });
  const contradictions = detectContradictions([oldFact, freshFact], 'dec-phase2', new Date('2026-12-10'));
  assert.equal(contradictions.length, 1);
  assert.equal(contradictions[0].claimAClaim, oldFact.extractedClaim);
  assert.equal(contradictions[0].claimBClaim, freshFact.extractedClaim);
  assert.equal(contradictions[0].claimASource, oldFact.sourceDocument);
  assert.equal(contradictions[0].claimBSource, freshFact.sourceDocument);

  // Dependency chain concentration + cycle detection
  const bottleneck = makeEvidence({
    id: 'ev-bottleneck',
    title: 'Unverified NTT Channel Ramp Assumption',
    epistemicType: 'ASSUMPTION',
    verificationStatus: 'unverified',
  });
  const dep1 = makeEvidence({
    id: 'ev-dep1',
    title: 'Revenue Forecast Dependent',
    dependsOnEvidenceIds: ['ev-bottleneck', 'ev-dep2'],
  });
  const dep2 = makeEvidence({
    id: 'ev-dep2',
    title: 'Payback Forecast Dependent',
    dependsOnEvidenceIds: ['ev-bottleneck', 'ev-dep1'],
  });

  const graph = analyzeEvidenceDependencies([bottleneck, dep1, dep2]);
  assert.equal(graph.concentrations.length, 1);
  assert.equal(graph.concentrations[0].assumptionId, 'ev-bottleneck');
  assert.equal(graph.concentrations[0].dependentCount, 2);
  assert.equal(graph.concentrations[0].riskLevel, 'critical');
  assert.equal(graph.cycles.length >= 1, true);
});

// ---------------------------------------------------------------------------
// 3. 7-STAGE COUNCIL ORCHESTRATION & AI EXTRACTION TESTS (MOCKED GEMINI SDK)
// ---------------------------------------------------------------------------

test('Phase 2 Orchestrator: AI claim extraction enforces grounding, prompt versioning, and token/cost telemetry', async () => {
  const docText =
    '[Page 2]\nSingapore enterprise fintech compliance cycle requires 120 days via MAS sandbox.\n\n[Page 3]\nCloudNexus lowered APAC seat pricing by 22% in Q3 2026.';

  const mockGen: GenerateContentFn = async (params) => {
    assert.equal(params.model, 'gemini-4-hydrogen');
    return {
      text: JSON.stringify([
        {
          title: 'MAS Sandbox Review Duration',
          epistemicType: 'FACT',
          sourceType: 'regulatory_filing',
          extractedClaim: 'MAS sandbox review cycle requires 120 days.',
          supportingPassage: 'Singapore enterprise fintech compliance cycle requires 120 days via MAS sandbox.',
          pageReference: 'Page 2',
        },
        {
          title: 'Unverified Revenue Triple Projection',
          epistemicType: 'FACT',
          sourceType: 'market_research',
          extractedClaim: 'Regional revenue will triple automatically.',
          supportingPassage: 'Completely fabricated passage not present anywhere in source.',
        },
      ]),
      usageMetadata: {
        promptTokenCount: 450,
        candidatesTokenCount: 150,
        totalTokenCount: 600,
      },
    };
  };

  const result = await extractClaimsWithAI({
    rawText: docText,
    documentName: 'MAS_Brief_2026.pdf',
    documentId: 'doc-123',
    decisionId: 'dec-phase2',
    modelName: 'gemini-4-hydrogen',
    allowFallback: true,
    generateContentFn: mockGen,
  });

  assert.equal(result.sourceMode, 'gemini');
  assert.equal(result.promptVersion, EXTRACTION_PROMPT_VERSION);
  assert.equal(result.promptTokens, 450);
  assert.equal(result.outputTokens, 150);
  assert.equal(result.tokenUsage, 600);
  assert.equal(result.estimatedCostUsd > 0, true);
  assert.equal(result.items.length, 2);

  // Claim 1 grounded -> provisional & documented_fact (never auto-verified)
  assert.equal(result.items[0].epistemicType, 'FACT');
  assert.equal(result.items[0].verificationStatus, 'provisional');
  assert.equal(result.items[0].claimSubcategory, 'documented_fact');
  assert.equal(result.items[0].pageReference, 'Page 2');

  // Claim 2 ungrounded -> downgraded to ASSUMPTION / unverified_assertion
  assert.equal(result.items[1].epistemicType, 'ASSUMPTION');
  assert.equal(result.items[1].verificationStatus, 'unverified');
  assert.equal(result.items[1].claimSubcategory, 'unverified_assertion');
  assert.match(result.items[1].sourceLimitation || '', /could not be lexically verified/i);
});

test('Phase 2 Orchestrator: runs genuine 7-stage pipeline (5 parallel specialists -> Skeptic cross-review -> Arbiter), handles partial_fallback, and obeys allowFallback=false', async () => {
  const decision = makeDecision();
  const evidence = [makeEvidence(), makeEvidence({ id: 'ev-2', epistemicType: 'ASSUMPTION', verificationStatus: 'unverified', title: 'MAS Fast Track Assumption', extractedClaim: 'MAS approval takes 90 days.' })];
  const callLog: Array<{ contents: string; system: string }> = [];

  const buildSpecialistPayload = (roleLabel: string, conf: number) =>
    JSON.stringify({
      confidence: conf,
      confidenceRationale: `${roleLabel} rationale anchored in ev-1 and ev-2.`,
      summary: `${roleLabel} independent evaluation of Singapore cluster rollout.`,
      reasoningSteps: [`Step 1 by ${roleLabel}`, `Step 2 by ${roleLabel}`],
      evidenceIds: ['ev-1'],
      assumptionsChallenged: ['MAS Fast Track Assumption'],
      risksIdentified: [`${roleLabel} regulatory variance risk`],
      uncertainties: [`${roleLabel} open uncertainty`],
      recommendations: [`${roleLabel} phased capital gate`],
    });

  const fullMockGenerator: GenerateContentFn = async (params) => {
    const system = String(params.config?.systemInstruction || '');
    const contents = String(params.contents || '');
    callLog.push({ system, contents });

    if (system.includes('Victoria Thorne')) {
      // Stage 5 Skeptic MUST receive Stage 4 cross-review outputs from specialists
      assert.match(contents, /Stage 4 Cross-Agent Review Dossier/);
      assert.match(contents, /Elena Vance/);
      assert.match(contents, /Marcus Sterling/);
      return {
        text: JSON.stringify({
          confidence: 84,
          confidenceRationale: 'Red-team challenge triggered by unverified MAS Fast Track Assumption.',
          summary: 'Skeptic challenges immediate Phase-1 capex ahead of MAS TRM compliance audit.',
          reasoningSteps: ['Falsification check on 90-day MAS timeline'],
          evidenceIds: ['ev-2'],
          assumptionsChallenged: ['MAS Fast Track Assumption'],
          risksIdentified: ['Regulatory launch freeze'],
          uncertainties: ['Actual MAS committee turnaround'],
          recommendations: ['Gate deployment until MAS written confirmation'],
          disagreements: 'Disputes optimistic timeline pacing.',
        }),
        usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 200, totalTokenCount: 700 },
      };
    }

    if (system.includes('Justice Ronald Vance')) {
      // Stage 7 Arbiter MUST receive both specialist dossier AND Stage 5 Skeptic challenge
      assert.match(contents, /Stage 4 Cross-Review Dossier/);
      assert.match(contents, /Stage 5 Adversarial Red Team Challenge/);
      return {
        text: JSON.stringify({
          verdict: 'Proceed with conditions',
          consensusScore: 81,
          areasOfAgreement: ['Singapore demand justifies regional node', 'Phase-1 budget cap at $1.4M must hold'],
          unresolvedUncertainties: ['MAS TRM external penetration audit timeline'],
          synthesizedRecommendation: 'Proceed conditionally with gated Phase-1 tranche.',
          arbiterFinding: {
            confidence: 81,
            confidenceRationale: 'Balanced 5 specialist views against Skeptic regulatory challenge.',
            summary: 'Arbitrated phased entry with mandatory MAS compliance gate.',
            reasoningSteps: ['Reconciled Strategist urgency with Skeptic regulatory holdback.'],
            evidenceIds: ['ev-1', 'ev-2'],
            assumptionsChallenged: ['MAS Fast Track Assumption'],
            risksIdentified: ['Regulatory freeze risk'],
            uncertainties: ['MAS approval date'],
            recommendations: ['Submit advisory verdict to Board in Decision Lab'],
          },
          disagreements: [
            {
              topic: 'Compliance Gate Timing',
              agentA: 'Elena Vance (Strategist)',
              agentB: 'Victoria Thorne (Skeptic)',
              positionA: 'Provision infra concurrently with MAS application.',
              positionB: 'Hold infra capex until written MAS clearance.',
              severity: 'material',
              drivingEvidence: ['ev-1', 'ev-2'],
              drivingAssumptions: ['MAS Fast Track Assumption'],
              arbiterResolution: 'Cap pre-clearance spend at $250k design & sandbox fees.',
            },
          ],
          alternatives: [
            {
              id: 'alt-gated',
              title: 'Gated Singapore Tranche',
              score: 88,
              expectedValue: 3200000,
              strategicFit: 92,
              riskScore: 34,
              pros: ['Contains regulatory tail risk'],
              cons: ['Adds 60 days lead time'],
              status: 'recommended',
            },
            {
              id: 'alt-unhedged',
              title: 'Full Upfront Capex',
              score: 54,
              expectedValue: 2600000,
              strategicFit: 80,
              riskScore: 76,
              pros: ['Faster hardware booking'],
              cons: ['High sunk cost risk'],
              status: 'rejected',
              rejectionReason: 'Violates risk guardrail prior to MAS approval.',
            },
          ],
        }),
        usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 300, totalTokenCount: 900 },
      };
    }

    const roleTag = system.includes('Elena Vance')
      ? 'Strategist'
      : system.includes('Julian Chen')
      ? 'Researcher'
      : system.includes('Marcus Sterling')
      ? 'Financial Analyst'
      : system.includes('Nikhil Rao')
      ? 'Simulator'
      : 'Risk Officer';
    return {
      text: buildSpecialistPayload(roleTag, 82),
      usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 100, totalTokenCount: 400 },
    };
  };

  const fullResult = await executeCouncilDeliberation({
    decision,
    evidence,
    contradictions: [],
    latestSimulation: null,
    modelName: 'gemini-4-hydrogen',
    allowFallback: true,
    executedByEmail: 'analyst@acme.com',
    generateContentFn: fullMockGenerator,
  });

  // 5 parallel specialists + 1 Skeptic + 1 Arbiter = 7 LLM calls across 7 orchestration stages
  assert.equal(callLog.length, 7);
  assert.equal(fullResult.run.sourceMode, 'gemini');
  assert.equal(fullResult.run.promptVersion, COUNCIL_PROMPT_VERSION);
  assert.equal(fullResult.run.orchestrationStages?.length, 7);
  assert.equal(fullResult.run.findings.length, 7);
  assert.equal(fullResult.run.promptTokens, 5 * 300 + 500 + 600);
  assert.equal(fullResult.run.outputTokens, 5 * 100 + 200 + 300);
  assert.equal(fullResult.run.tokenUsage, 5 * 400 + 700 + 900);
  assert.equal(fullResult.run.estimatedCostUsd! > 0, true);
  assert.match(fullResult.run.synthesizedRecommendation, /advisory/i);
  assert.equal(fullResult.run.disagreements?.[0].drivingEvidence?.length, 2);
  assert.equal(fullResult.run.disagreements?.[0].drivingAssumptions?.[0], 'MAS Fast Track Assumption');

  // Partial fallback: fail one specialist -> Stage 3 marks fallback, overall sourceMode === 'partial_fallback'
  const partialMockGenerator: GenerateContentFn = async (params) => {
    const system = String(params.config?.systemInstruction || '');
    if (system.includes('Marcus Sterling')) {
      throw new Error('Transient 503 rate limit');
    }
    return fullMockGenerator(params);
  };

  const partialResult = await executeCouncilDeliberation({
    decision,
    evidence,
    contradictions: [],
    latestSimulation: null,
    modelName: 'gemini-4-hydrogen',
    allowFallback: true,
    executedByEmail: 'analyst@acme.com',
    generateContentFn: partialMockGenerator,
  });
  assert.equal(partialResult.run.sourceMode, 'partial_fallback');
  assert.match(partialResult.warning || '', /Partial deterministic fallback/i);
  assert.equal(
    partialResult.run.findings.find((f) => f.agentRole === 'financial_analyst')?.sourceMode,
    'deterministic_fallback'
  );
  assert.equal(
    partialResult.run.findings.find((f) => f.agentRole === 'strategist')?.sourceMode,
    'gemini'
  );

  // Strict mode: allowFallback = false MUST throw rather than returning fallback silently
  await assert.rejects(
    () =>
      executeCouncilDeliberation({
        decision,
        evidence,
        contradictions: [],
        latestSimulation: null,
        modelName: 'gemini-4-hydrogen',
        allowFallback: false,
        executedByEmail: 'analyst@acme.com',
        generateContentFn: partialMockGenerator,
      }),
    /fallback is disabled/i
  );
});

// ---------------------------------------------------------------------------
// 4. EXPRESS API INTEGRATION TESTS FOR PHASE 2 ROUTES
// ---------------------------------------------------------------------------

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

test('Phase 2 HTTP: /api/evidence/upload (XLSX & failed .xlsm), /api/evidence/extract, /api/evidence/:id/dependencies, /api/council/execute', async () => {
  const workspaceId = 501;
  const decisionsList = [makeDecision()];
  const evidenceStore: EvidenceItem[] = [];
  const docStore: EvidenceDocumentRecord[] = [];
  const contradictionStore: EvidenceContradiction[] = [];
  const councilRuns: CouncilRun[] = [];
  const auditEvents: Array<Record<string, unknown>> = [];
  let evCounter = 0;

  const settings: SystemSettingsRecord = {
    id: 'settings-501',
    workspaceId,
    activeModel: 'gemini-4-hydrogen',
    allowFallback: true,
    requireDualApproval: false,
    preventSelfApproval: true,
    freshnessThresholdDays: 180,
    categoryFreshnessPolicies: { internal_metric: 60 },
    updatedByEmail: 'analyst@acme.com',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const fakeRepo = {
    PolicyError,
    async getOrCreateUserAndWorkspaces(uid: string, email: string, displayName?: string) {
      const role: WorkspaceRole = uid === 'uid-observer' ? 'observer' : 'analyst';
      return {
        dbUser: { id: 1, uid, email, displayName: displayName || email },
        workspaces: [
          {
            id: workspaceId,
            organizationId: 1,
            organizationName: 'Acme Corp',
            name: 'Phase 2 Tenant',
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
      return decisionsList;
    },
    async getDecisionById(_wsId: number, id: string) {
      return decisionsList.find((d) => d.id === id) || null;
    },
    async updateDecision(input: { decisionId: string; updates: Partial<Decision> }) {
      const dec = decisionsList.find((d) => d.id === input.decisionId);
      if (!dec) return null;
      Object.assign(dec, input.updates);
      return dec;
    },
    async getEvidence(_wsId: number, decisionId?: string) {
      return decisionId ? evidenceStore.filter((e) => e.associatedDecisionId === decisionId) : evidenceStore;
    },
    async createEvidence(input: { item: Partial<EvidenceItem> }) {
      evCounter++;
      const created = makeEvidence({
        ...input.item,
        id: `ev-db-${evCounter}`,
        associatedDecisionId: input.item.associatedDecisionId || 'dec-phase2',
      });
      evidenceStore.unshift(created);
      return created;
    },
    async updateEvidenceDependencies(input: { evidenceId: string; dependsOnEvidenceIds: string[] }) {
      const target = evidenceStore.find((e) => e.id === input.evidenceId);
      if (!target) return null;
      target.dependsOnEvidenceIds = input.dependsOnEvidenceIds;
      return target;
    },
    async saveEvidenceDocument(input: {
      decisionId?: string | null;
      fileName: string;
      mimeType: string;
      fileSize: number;
      fileHash: string;
      extractedText: string;
      pageCount?: number | null;
      extractedClaimsCount?: number;
      extractionStatus?: 'completed' | 'failed';
      errorMessage?: string | null;
      uploadedByUid: string;
    }) {
      const doc: EvidenceDocumentRecord = {
        id: `doc-${docStore.length + 1}`,
        decisionId: input.decisionId ?? null,
        fileName: input.fileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        fileHash: input.fileHash,
        extractedText: input.extractedText,
        extractionStatus: input.extractionStatus ?? 'completed',
        errorMessage: input.errorMessage ?? null,
        pageCount: input.pageCount ?? 1,
        extractedClaimsCount: input.extractedClaimsCount ?? 0,
        duplicateDetected: false,
        uploadedByUid: input.uploadedByUid,
        createdAt: new Date().toISOString(),
      };
      docStore.unshift(doc);
      return doc;
    },
    async updateEvidenceDocumentClaimsCount(_wsId: number, docId: string, count: number) {
      const found = docStore.find((d) => d.id === docId);
      if (found) found.extractedClaimsCount = count;
    },
    async getEvidenceDocuments() {
      return docStore;
    },
    async getContradictions() {
      return contradictionStore;
    },
    async upsertDetectedContradictions(_wsId: number, items: Omit<EvidenceContradiction, 'id' | 'createdAt'>[]) {
      const added = items.map((c, idx) => ({
        ...c,
        id: `contr-${contradictionStore.length + idx + 1}`,
        createdAt: new Date().toISOString(),
      }));
      contradictionStore.push(...added);
      return added;
    },
    async getSimulationRuns() {
      return [];
    },
    async saveCouncilRun(_wsId: number, run: CouncilRun) {
      councilRuns.unshift(run);
      return run;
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
    if (token === 'tok-observer') return makeDecodedToken('uid-observer', 'obs@acme.com', 'Observer');
    return makeDecodedToken('uid-analyst', 'analyst@acme.com', 'Analyst');
  };

  const mockGen: GenerateContentFn = async (params) => {
    const sys = String(params.config?.systemInstruction || '');
    if (sys.includes('Principal Intelligence Officer')) {
      return {
        text: JSON.stringify([
          {
            title: 'Singapore Cohort CAC Payback',
            epistemicType: 'FACT',
            sourceType: 'internal_metric',
            extractedClaim: 'Singapore cohort payback measured 13.2 months.',
            supportingPassage: 'Singapore | 1280 | 13.2',
            pageReference: 'Sheet: UnitEconomics',
          },
        ]),
        usageMetadata: { promptTokenCount: 220, candidatesTokenCount: 80, totalTokenCount: 300 },
      };
    }
    if (sys.includes('Victoria Thorne')) {
      return {
        text: JSON.stringify({
          confidence: 80,
          confidenceRationale: 'Challenged payback sustainability under incumbent discounts.',
          summary: 'Skeptic demands stress-test of 13.2mo payback.',
          reasoningSteps: ['Reviewed Singapore cohort sample'],
          evidenceIds: ['ev-db-1'],
          assumptionsChallenged: ['Stable CAC'],
          risksIdentified: ['CAC inflation'],
          uncertainties: ['Q1 competitor pricing'],
          recommendations: ['Cap tranche 1'],
        }),
        usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 100, totalTokenCount: 400 },
      };
    }
    if (sys.includes('Justice Ronald Vance')) {
      return {
        text: JSON.stringify({
          verdict: 'Proceed with conditions',
          consensusScore: 83,
          areasOfAgreement: ['Singapore payback validates initial beachhead'],
          unresolvedUncertainties: ['Competitive pricing in Q1'],
          synthesizedRecommendation: 'Advisory recommendation: proceed with phased tranche.',
          arbiterFinding: {
            confidence: 83,
            confidenceRationale: 'Aligned specialists and Skeptic conditions.',
            summary: 'Conditional Singapore rollout recommended.',
            reasoningSteps: ['Validated ev-db-1 payback metric'],
            evidenceIds: ['ev-db-1'],
            assumptionsChallenged: ['Stable CAC'],
            risksIdentified: ['CAC inflation'],
            uncertainties: ['Q1 pricing'],
            recommendations: ['Board vote required'],
          },
          disagreements: [],
          alternatives: [
            {
              id: 'alt-1',
              title: 'Phased Rollout',
              score: 88,
              expectedValue: 3100000,
              strategicFit: 92,
              riskScore: 30,
              pros: ['Limits burn'],
              cons: ['Slower launch'],
              status: 'recommended',
            },
          ],
        }),
        usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 150, totalTokenCount: 550 },
      };
    }
    return {
      text: JSON.stringify({
        confidence: 85,
        confidenceRationale: 'Grounded in uploaded XLSX cohort data.',
        summary: 'Specialist analysis complete.',
        reasoningSteps: ['Evaluated cohort economics'],
        evidenceIds: ['ev-db-1'],
        assumptionsChallenged: ['Static CAC'],
        risksIdentified: ['Execution slip'],
        uncertainties: ['Hiring speed'],
        recommendations: ['Enforce monthly burn checkpoint'],
      }),
      usageMetadata: { promptTokenCount: 250, candidatesTokenCount: 90, totalTokenCount: 340 },
    };
  };

  const app = createKairosApp({
    verifyIdToken,
    repo: fakeRepo as unknown as typeof repoModule,
    checkDbHealth: async () => true,
    generateContentFn: mockGen,
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

  try {
    // 1. Upload real XLSX file
    const wb = new ExcelJS.Workbook();
    const s1 = wb.addWorksheet('UnitEconomics');
    s1.addRow(['Region', 'CAC_USD', 'Payback_Months']);
    s1.addRow(['Singapore', 1280, 13.2]);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const formOk = new FormData();
    formOk.append('file', new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Cohort.xlsx');
    formOk.append('decisionId', 'dec-phase2');
    const uploadOk = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst' },
      body: formOk,
    });
    assert.equal(uploadOk.status, 201);
    const uploadJson = (await uploadOk.json()) as {
      document: EvidenceDocumentRecord;
      extracted: EvidenceItem[];
      tokenUsage: number;
      promptVersion: string;
    };
    assert.equal(uploadJson.document.extractionStatus, 'completed');
    assert.equal(uploadJson.document.extractedClaimsCount, 1);
    assert.equal(uploadJson.extracted.length, 1);
    assert.equal(uploadJson.tokenUsage, 300);
    assert.equal(uploadJson.promptVersion, EXTRACTION_PROMPT_VERSION);

    // 2. Upload rejected .xlsm file -> persists failed status + 400 response
    const formBad = new FormData();
    formBad.append('file', new Blob([Buffer.from('macro-binary')], { type: 'application/octet-stream' }), 'Bad.xlsm');
    formBad.append('decisionId', 'dec-phase2');
    const uploadBad = await fetch(`${baseUrl}/api/evidence/upload`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst' },
      body: formBad,
    });
    assert.equal(uploadBad.status, 400);
    const uploadBadJson = (await uploadBad.json()) as { document: EvidenceDocumentRecord; error: string };
    assert.equal(uploadBadJson.document.extractionStatus, 'failed');
    assert.match(uploadBadJson.error, /macro-enabled/i);

    // 3. Extract from raw text & verify audit + token telemetry
    const extractRes = await fetch(`${baseUrl}/api/evidence/extract`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: 'Singapore | 1280 | 13.2 verified pilot transaction ledger.',
        documentName: 'Cohort_Manual_Note.md',
        decisionId: 'dec-phase2',
      }),
    });
    assert.equal(extractRes.status, 200);
    const extractJson = (await extractRes.json()) as { extracted: EvidenceItem[]; tokenUsage: number; estimatedCostUsd: number };
    assert.equal(extractJson.extracted.length, 1);
    assert.equal(extractJson.tokenUsage, 300);
    assert.equal(extractJson.estimatedCostUsd > 0, true);

    // 4. Link evidence dependencies & fetch dependency graph summary
    const depPatch = await fetch(`${baseUrl}/api/evidence/${extractJson.extracted[0].id}/dependencies`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ dependsOnEvidenceIds: [uploadJson.extracted[0].id] }),
    });
    assert.equal(depPatch.status, 200);
    const depGraphRes = await fetch(`${baseUrl}/api/evidence/dependencies?decisionId=dec-phase2`, {
      headers: { Authorization: 'Bearer tok-observer' },
    });
    assert.equal(depGraphRes.status, 200);
    const depGraphJson = (await depGraphRes.json()) as { edges: unknown[] };
    assert.equal(depGraphJson.edges.length, 1);

    // 5. Execute 7-stage Agent Council & verify RBAC blocks observer
    const observerCouncil = await fetch(`${baseUrl}/api/council/execute`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-observer', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionId: 'dec-phase2' }),
    });
    assert.equal(observerCouncil.status, 403);

    const analystCouncil = await fetch(`${baseUrl}/api/council/execute`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-analyst', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionId: 'dec-phase2' }),
    });
    assert.equal(analystCouncil.status, 200);
    const councilJson = (await analystCouncil.json()) as CouncilRun;
    assert.equal(councilJson.sourceMode, 'gemini');
    assert.equal(councilJson.orchestrationStages?.length, 7);
    assert.equal(councilJson.findings.length, 7);
    assert.equal(councilJson.tokenUsage, 5 * 340 + 400 + 550);
    assert.equal(councilJson.estimatedCostUsd! > 0, true);
    assert.equal(auditEvents.some((a) => a.action === 'COUNCIL_EXECUTED'), true);
    assert.equal(auditEvents.some((a) => a.action === 'EVIDENCE_EXTRACTED_AI'), true);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});
