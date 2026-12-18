/**
 * KAIROS// Data Types & Contracts (v1.0)
 * The Operating System for Strategic Decisions
 */

export type EpistemicClassification = 'FACT' | 'ASSUMPTION' | 'HYPOTHESIS' | 'RECOMMENDATION';

export type RiskTolerance = 'conservative' | 'moderate' | 'calculated' | 'aggressive';

export type DecisionStatus =
  | 'draft'
  | 'investigating'
  | 'simulating'
  | 'recommended'
  | 'approved'
  | 'in_execution'
  | 'monitored'
  | 'archived';

export type WorkspaceRole =
  | 'owner'
  | 'admin'
  | 'executive'
  | 'analyst'
  | 'researcher'
  | 'reviewer'
  | 'observer';

export type PermissionAction =
  | 'decision:create'
  | 'decision:edit'
  | 'decision:transition'
  | 'decision:delete'
  | 'evidence:create'
  | 'evidence:verify'
  | 'evidence:upload'
  | 'council:execute'
  | 'simulation:run'
  | 'dependency:modify'
  | 'approval:vote'
  | 'execution:edit'
  | 'reality:record'
  | 'workspace:manage'
  | 'settings:manage'
  | 'audit:verify';

export interface DecisionConstraint {
  id: string;
  type: 'budget' | 'regulatory' | 'timeline' | 'technical' | 'resource';
  description: string;
  isHardConstraint: boolean;
}

export interface DecisionObjective {
  id: string;
  metric: string;
  targetValue: string;
  priority: 'primary' | 'secondary' | 'ancillary';
}

export interface Decision {
  id: string;
  workspaceId?: number;
  code: string; // e.g. "DEC-2026-084"
  title: string;
  problemStatement: string;
  organization: string;
  industry: string;
  geographicScope: string;
  decisionOwner: string;
  strategicObjective: string;
  capitalAllocation: number; // in USD
  budget: number;
  timeHorizonMonths: number;
  riskTolerance: RiskTolerance;
  constraints: DecisionConstraint[];
  objectives: DecisionObjective[];
  successCriteria: string[];
  status: DecisionStatus;
  version: number;
  createdByUid?: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface DecisionVersionRecord {
  id: number;
  decisionId: string;
  version: number;
  snapshot: Decision;
  changeSummary: string;
  authorEmail: string;
  createdAt: string;
  changedFields?: string[];
}

export type ClaimSubcategory =
  | 'documented_fact'
  | 'independently_verified_fact'
  | 'unverified_assertion'
  | 'management_assumption'
  | 'testable_hypothesis'
  | 'strategic_recommendation';

export interface ConfidenceFactors {
  sourceCredibility: number; // 0-100
  corroboration: number; // 0-100
  recency: number; // 0-100
  extractionReliability: number; // 0-100
  verificationBonus: number; // -22 to +12
  contradictionPenalty: number; // 0 to 35
  computedScore: number; // 0-100
}

export interface EvidenceDocumentRecord {
  id: string;
  decisionId?: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  extractedText: string;
  extractionStatus: 'completed' | 'failed';
  errorMessage?: string | null;
  pageCount?: number | null;
  extractedClaimsCount?: number;
  duplicateDetected?: boolean;
  uploadedByUid: string;
  createdAt: string;
}

export interface EvidenceItem {
  id: string;
  title: string;
  epistemicType: EpistemicClassification;
  claimSubcategory?: ClaimSubcategory;
  sourceType: 'financial_report' | 'market_research' | 'internal_metric' | 'expert_testimony' | 'regulatory_filing' | 'contract';
  sourceDocument: string;
  documentId?: string | null;
  sourceUrl?: string;
  pageReference?: string;
  sourceLimitation?: string;
  publicationDate: string;
  retrievalDate: string;
  lastVerifiedAt?: string | null;
  reviewByDate?: string | null;
  freshnessPolicyDays?: number;
  isStale?: boolean;
  daysSincePublication?: number;
  extractedClaim: string;
  supportingPassage: string;
  verificationStatus: 'verified' | 'unverified' | 'disputed' | 'provisional';
  confidenceScore: number; // 0 - 100
  confidenceFactors?: ConfidenceFactors;
  reliabilityExplanation: string;
  extractionModel?: string | null;
  extractionSourceMode?: 'gemini' | 'deterministic_fallback' | 'manual';
  extractionPromptVersion?: string | null;
  associatedDecisionId: string;
  dependsOnEvidenceIds?: string[];
  relatedEntityIds: string[];
  isDemo?: boolean;
}

export interface EvidenceDependencyConcentration {
  assumptionId: string;
  assumptionTitle: string;
  epistemicType: EpistemicClassification;
  verificationStatus: EvidenceItem['verificationStatus'];
  dependentCount: number;
  dependentIds: string[];
  dependentTitles: string[];
  riskLevel: 'critical' | 'warning';
}

export interface EvidenceDependencyEdge {
  fromId: string;
  toId: string;
  fromTitle: string;
  toTitle: string;
  toEpistemicType: EpistemicClassification;
  toVerificationStatus: EvidenceItem['verificationStatus'];
}

export interface EvidenceDependencyGraphSummary {
  edges: EvidenceDependencyEdge[];
  concentrations: EvidenceDependencyConcentration[];
  cycles: string[][];
  ungroundedClaimIds: string[];
}

export interface EvidenceContradiction {
  id: string;
  decisionId: string;
  claimAId: string;
  claimBId: string;
  claimATitle?: string;
  claimBTitle?: string;
  claimAClaim?: string;
  claimBClaim?: string;
  claimASource?: string;
  claimBSource?: string;
  metricOrTopic: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  resolutionStatus: 'unresolved' | 'qualified' | 'resolved';
  resolutionNote?: string;
  resolvedByEmail?: string | null;
  createdAt: string;
}

export type EntityType =
  | 'decision'
  | 'company'
  | 'person'
  | 'organization'
  | 'financial_variable'
  | 'market_event'
  | 'research_finding'
  | 'evidence'
  | 'risk'
  | 'assumption'
  | 'hypothesis'
  | 'strategic_objective'
  | 'dependency'
  | 'recommendation';

export type RelationshipType =
  | 'influences'
  | 'supports'
  | 'contradicts'
  | 'depends_on'
  | 'threatens'
  | 'enables'
  | 'correlates_with'
  | 'derived_from'
  | 'associated_with'
  | 'supersedes';

export interface GraphEntity {
  id: string;
  decisionId?: string | null;
  label: string;
  type: EntityType;
  value?: number;
  unit?: string;
  status?: string;
  cluster: string;
  confidence?: number;
  details?: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
}

export interface GraphRelationship {
  id: string;
  source: string;
  target: string;
  type: RelationshipType;
  label?: string;
  weight?: number;
  isDirectional: boolean;
}

export type AgentRole =
  | 'strategist'
  | 'researcher'
  | 'financial_analyst'
  | 'skeptic'
  | 'simulator'
  | 'risk_officer'
  | 'arbiter';

export interface AgentProfile {
  role: AgentRole;
  name: string;
  title: string;
  mandate: string;
  avatarColor: string;
  badge: string;
}

export interface AgentDisagreement {
  id: string;
  topic: string;
  agentA: string;
  agentB: string;
  positionA: string;
  positionB: string;
  severity: 'moderate' | 'material' | 'critical';
  drivingEvidence?: string[];
  drivingAssumptions?: string[];
  arbiterResolution: string;
}

export type CouncilVerdict =
  | 'Proceed'
  | 'Proceed with conditions'
  | 'Defer pending evidence'
  | 'Reject'
  | 'Escalate to board'
  | 'Escalate for further review';

export interface AgentFinding {
  agentRole: AgentRole;
  agentName: string;
  status: 'pending' | 'running' | 'completed' | 'flagged';
  stage?: 'independent_analysis' | 'adversarial_challenge' | 'final_arbitration';
  confidence: number; // 0-100
  confidenceRationale?: string;
  summary: string;
  reasoningSteps: string[];
  evidenceIds: string[];
  assumptionsChallenged: string[];
  risksIdentified: string[];
  uncertainties?: string[];
  recommendations: string[];
  disagreements?: string;
  promptVersion?: string;
  tokenUsage?: number;
  estimatedCostUsd?: number;
  executionDurationMs?: number;
  sourceMode?: 'gemini' | 'deterministic_fallback';
  timestamp: string;
}

export interface AlternativeEvaluation {
  id: string;
  title: string;
  score: number; // 0 - 100
  expectedValue: number; // in USD
  strategicFit: number; // 0 - 100
  riskScore: number; // 0 - 100
  pros: string[];
  cons: string[];
  status: 'recommended' | 'viable_alternative' | 'rejected';
  rejectionReason?: string;
}

export interface CouncilStageTrace {
  stageNumber: number;
  name: string;
  status: 'completed' | 'fallback' | 'skipped';
  agents: string[];
  durationMs: number;
  tokenUsage: number;
  note?: string;
}

export interface CouncilRun {
  id: string;
  decisionId: string;
  timestamp: string;
  status: 'idle' | 'running' | 'completed';
  verdict?: CouncilVerdict;
  consensusScore: number;
  areasOfAgreement?: string[];
  unresolvedUncertainties: string[];
  disagreements?: AgentDisagreement[];
  alternatives: AlternativeEvaluation[];
  synthesizedRecommendation: string;
  findings: AgentFinding[];
  orchestrationStages?: CouncilStageTrace[];
  tokenUsage: number;
  promptTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  modelUsed: string;
  promptVersion?: string;
  sourceMode?: 'gemini' | 'deterministic_fallback' | 'partial_fallback' | 'demo_sandbox';
  executedByEmail?: string | null;
}

export type DistributionType = 'normal' | 'lognormal' | 'uniform' | 'triangular' | 'discrete';

export interface DiscreteBucket {
  multiplier: number;
  probability: number;
}

export interface SimulationDistributionsConfig {
  growth: DistributionType;
  cac: DistributionType;
  opex: DistributionType;
  discreteWeights?: DiscreteBucket[];
}

export interface SimulationCorrelationsConfig {
  growthCac: number; // -0.9 to 0.9
  growthOpex: number; // -0.9 to 0.9
  cacOpex: number; // -0.9 to 0.9
}

export interface SimulationParameters {
  capitalAllocation: number;
  budget: number;
  annualGrowthRate: number; // in %
  cac: number; // customer acquisition cost in USD
  conversionRate: number; // in %
  baseRevenue: number;
  opex: number;
  marketSize: number;
  interestRate: number; // in %
  hiringCosts: number;
  projectDurationMonths: number;
  scenarioWeight: number;
  grossMarginPct?: number; // default 72%
  monthlyChurnPct?: number; // default 2.5%
  taxRatePct?: number; // corporate tax rate on positive EBIT (default 21%)
  workingCapitalPct?: number; // incremental working capital % of revenue growth (default 8%)
  debtFinancing?: number; // optional external debt principal in USD (default 0)
  debtInterestRatePct?: number; // annual debt coupon rate % (default 6.5%)
  iterations?: number; // 250 - 5000
  seed?: number;
  distributions?: SimulationDistributionsConfig;
  correlations?: SimulationCorrelationsConfig;
}

export interface MonthlyCashflowPoint {
  month: number;
  revenue: number;
  operatingCosts: number;
  ebit?: number;
  taxExpense?: number;
  workingCapitalDelta?: number;
  debtService?: number;
  netCashflow: number;
  cumulativeCash: number;
  fcf?: number;
}

export interface SimulationDistributionBin {
  binMin: number;
  binMax: number;
  binMid: number;
  frequency: number;
  percentile: number;
}

export interface SensitivityDriver {
  variable: string;
  baseValue: number;
  unit: string;
  p10NPVImpact: number;
  p90NPVImpact: number;
  elasticity: number;
  mode?: 'local' | 'global';
  correlationWithNPV?: number;
  varianceContributionPct?: number;
}

export interface ScenarioComparisonEntry {
  scenarioName: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test';
  expectedNPV: number;
  expectedIRR: number;
  breakEvenMonth: number;
  probabilityOfProfitability: number;
  p10NPV: number;
  p50NPV: number;
  p90NPV: number;
  fcfYear1: number;
}

export interface ConvergenceDiagnostics {
  iterations: number;
  seed: number;
  runningMeanMidpoint: number;
  runningMeanFinal: number;
  relativeDriftPct: number;
  standardErrorNPV: number;
  converged: boolean;
  correlationMatrixValid: boolean;
}

export interface SimulationOutput {
  scenarioName: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test';
  expectedNPV: number;
  expectedIRR: number; // %
  breakEvenMonth: number;
  probabilityOfProfitability: number; // %
  p10NPV: number;
  p50NPV: number;
  p90NPV: number;
  ltv?: number;
  ltvCacRatio?: number;
  grossMarginPct?: number;
  paybackMonths?: number;
  fcfYear1?: number;
  modelVersion?: string;
  convergence?: ConvergenceDiagnostics;
  monthlyTrajectory: MonthlyCashflowPoint[];
  distributionBins: SimulationDistributionBin[];
  sensitivityDrivers: SensitivityDriver[];
  globalSensitivityDrivers?: SensitivityDriver[];
  scenarioComparison?: ScenarioComparisonEntry[];
  modelCaveats?: string[];
  calculatedAt: string;
  modelNotes: string;
}

export interface SavedSimulationRun {
  id: string;
  decisionId: string | null;
  scenarioName: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test';
  seed: number;
  iterations: number;
  modelVersion: string;
  params: SimulationParameters;
  correlations?: SimulationCorrelationsConfig;
  distributions?: SimulationDistributionsConfig;
  output: SimulationOutput;
  createdByEmail?: string | null;
  createdAt: string;
}

export interface DependencyNodeInspection {
  id: string;
  name: string;
  unit: string;
  originalValue: number;
  modifiedValue: number;
  deltaPct: number;
  upstreamCause: string;
  propagationPath: string[];
  formulaSummary: string;
  downstreamEffects: string[];
  status: 'optimal' | 'warning' | 'critical';
}

export interface DependencyImpactAlert {
  variableId: string;
  variableName: string;
  previousValue: number;
  newValue: number;
  percentChange: number;
  level: 'stable' | 'warning' | 'critical';
  affectedDownstreamCount: number;
  invalidatedAssumptions: string[];
  recommendationThreatLevel: 'low' | 'moderate' | 'high' | 'severe';
  impactSummary: string;
  propagationPath: string[];
  appliedChanges?: Record<string, number>;
  nodeInspections?: DependencyNodeInspection[];
}

export interface DependencyVariable {
  id: string;
  code: string;
  name: string;
  currentValue: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  category: 'market' | 'financial' | 'operational' | 'macro';
  upstreamIds: string[];
  downstreamIds: string[];
  edgeWeights?: Record<string, number>;
  formulaSummary: string;
  status: 'optimal' | 'warning' | 'critical';
}

export interface CircularDependencyReport {
  hasCycles: boolean;
  cycles: string[][];
  disconnectedNodes: string[];
  invalidReferences: { nodeId: string; missingRef: string }[];
}

export interface ExecutionComment {
  id: string;
  authorEmail: string;
  text: string;
  createdAt: string;
}

export interface ExecutionStatusHistoryEntry {
  id: string;
  previousStage: ExecutionStage;
  newStage: ExecutionStage;
  previousProgress: number;
  newProgress: number;
  note?: string;
  changedByEmail?: string;
  changedAt: string;
}

export type ExecutionStage = 'backlog' | 'planned' | 'in_progress' | 'review' | 'blocked' | 'completed';

export interface ExecutionTask {
  id: string;
  decisionId: string;
  title: string;
  description: string;
  owner: string;
  deadline: string;
  stage: ExecutionStage;
  priority: 'critical' | 'high' | 'medium' | 'low';
  progressPercentage: number;
  budgetAllocated: number;
  dependencies: string[];
  blockers: string[];
  comments?: ExecutionComment[];
  statusHistory?: ExecutionStatusHistoryEntry[];
  completionEvidence?: string;
  linkedRecommendation: string;
  isOverdue?: boolean;
}

export type RootCauseCategory =
  | 'market_conditions'
  | 'execution_delay'
  | 'competitor_response'
  | 'pricing_pressure'
  | 'regulatory_friction'
  | 'model_misspecification';

export interface RealityMetricTracking {
  id: string;
  decisionId: string;
  metricName: string;
  category: 'revenue' | 'unit_economics' | 'adoption' | 'efficiency' | 'timeline';
  predictedValue: number;
  actualValue: number;
  absoluteError?: number;
  variancePct: number | null;
  forecastBias?: 'optimistic' | 'conservative' | 'calibrated';
  unit: string;
  observationDate: string;
  reportingPeriod?: string;
  source?: string;
  verificationStatus?: 'verified' | 'provisional' | 'disputed';
  status: 'on_track' | 'deviated' | 'underperforming' | 'outperforming';
  rootCauseCategory?: RootCauseCategory;
  rootCauseAnalysis: string;
  assumptionAccuracyRating: number; // 0 - 100
  lessonLearned: string;
  recordedByEmail?: string | null;
}

export interface CalibrationSummary {
  totalObservations: number;
  meanAbsoluteError: number;
  meanAccuracyScore: number;
  optimisticCount: number;
  conservativeCount: number;
  calibratedCount: number;
  dominantBias: 'optimistic' | 'conservative' | 'calibrated';
  trendDirection?: 'improving' | 'stable' | 'diverging' | 'insufficient_trend';
  calibrationRecommendation: string;
}

export interface InstitutionalLesson {
  decisionId: string;
  decisionCode: string;
  decisionTitle: string;
  industry: string;
  status: DecisionStatus;
  similarityScore: number;
  matchedDimensions: string[];
  dominantBias: CalibrationSummary['dominantBias'];
  keyLessons: string[];
  recurringRootCauses: RootCauseCategory[];
}

export interface ApprovalVote {
  voterUid: string;
  voterEmail: string;
  voterName: string;
  voterRole: WorkspaceRole;
  vote: 'approve' | 'approve_with_conditions' | 'reject' | 'defer';
  comment: string;
  conditions: string[];
  signature: string;
  votedAt: string;
}

export interface ApprovalRecord {
  id: string;
  decisionId: string;
  decisionTitle: string;
  decisionVersion?: number;
  requestedByEmail?: string | null;
  approverName: string;
  approverTitle: string;
  approverEmail?: string | null;
  approvedAt: string;
  status: 'approved' | 'approved_with_conditions' | 'rejected' | 'deferred' | 'pending' | 'superseded';
  quorumRequired?: number;
  votes?: ApprovalVote[];
  digitalSignature: string;
  conditionsImposed: string[];
  executiveMemo: string;
}

export interface ScorecardDimension {
  key: string;
  label: string;
  score: number; // 0-100
  weight: number;
  rationale: string;
  supportingObservations?: string[];
  missingInformation?: string[];
  unresolvedRisks?: string[];
  requiresHumanReview?: boolean;
}

export interface ScorecardResult {
  decisionId: string;
  overallScore: number;
  readinessBand: 'Board-Ready' | 'Conditional Readiness' | 'Needs Evidence' | 'High Fragility';
  dimensions: ScorecardDimension[];
  topGaps: string[];
  calculatedAt: string;
}

export interface WhatChangedAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'assumption' | 'evidence' | 'simulation' | 'dependency' | 'reality';
  title: string;
  detail: string;
  impactedArea: string;
  recommendedAction: string;
  affectedAssumptions?: string[];
  financialImplication?: string;
  reSimulationRecommended?: boolean;
  humanReviewRequired?: boolean;
}

export interface NotificationItem {
  id: string;
  type: 'alert' | 'warning' | 'success' | 'info';
  title: string;
  description: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditEventRecord {
  id: string;
  workspaceId: number;
  userUid: string;
  userEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  prevHash: string;
  eventHash: string;
  createdAt: string;
}

export interface AuditChainVerification {
  valid: boolean;
  totalEvents: number;
  brokenAtEventId?: string | null;
  checkedAt: string;
}

export interface SystemSettingsRecord {
  id: string;
  workspaceId: number;
  activeModel: string;
  allowFallback: boolean;
  requireDualApproval: boolean;
  preventSelfApproval: boolean;
  freshnessThresholdDays: number;
  categoryFreshnessPolicies?: Partial<Record<EvidenceItem['sourceType'], number>>;
  updatedByEmail?: string | null;
  updatedAt: string;
}

export interface ModelConfigHistoryRecord {
  id: number;
  workspaceId: number;
  previousModel: string | null;
  newModel: string;
  changedByEmail: string;
  createdAt: string;
}

export interface WorkspaceMemberRecord {
  id: number;
  userId: number;
  uid: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  createdAt: string;
}

export interface WorkspaceSummary {
  id: number;
  organizationId: number;
  organizationName: string;
  name: string;
  description: string;
  role: WorkspaceRole;
  isDemo: boolean;
}

export interface WorkspaceState {
  currentWorkspace: string;
  currentWorkspaceId?: number;
  isDemoMode: boolean;
  isAuthenticated: boolean;
  workspaces: string[];
  workspaceList?: WorkspaceSummary[];
  currentUser: {
    uid?: string;
    name: string;
    email: string;
    role: string;
    workspaceRole?: WorkspaceRole;
    accessTier: string;
  };
  systemStatus: 'nominal' | 'degraded' | 'calibrating';
}
