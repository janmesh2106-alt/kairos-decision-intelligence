/**
 * KAIROS v1.0 // PostgreSQL Drizzle Schema
 * Relational schema with multi-tenant organization & workspace isolation,
 * decision versioning, epistemic provenance, tamper-evident audit chain, and reality calibration.
 */

import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Executive User'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  organizationId: integer('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const memberships = pgTable('memberships', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  organizationId: integer('organization_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull().default('owner'), // owner | admin | executive | analyst | researcher | reviewer | observer
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const decisions = pgTable('decisions', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  problemStatement: text('problem_statement').notNull(),
  organizationName: text('organization_name').notNull(),
  industry: text('industry').notNull(),
  geographicScope: text('geographic_scope').notNull(),
  decisionOwner: text('decision_owner').notNull(),
  strategicObjective: text('strategic_objective').notNull(),
  capitalAllocation: doublePrecision('capital_allocation').notNull(),
  budget: doublePrecision('budget').notNull(),
  timeHorizonMonths: integer('time_horizon_months').notNull(),
  riskTolerance: text('risk_tolerance').notNull(),
  constraintsJson: jsonb('constraints_json').$type<unknown[]>().default([]).notNull(),
  objectivesJson: jsonb('objectives_json').$type<unknown[]>().default([]).notNull(),
  successCriteriaJson: jsonb('success_criteria_json').$type<string[]>().default([]).notNull(),
  tagsJson: jsonb('tags_json').$type<string[]>().default([]).notNull(),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdByUid: text('created_by_uid').notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const decisionVersions = pgTable('decision_versions', {
  id: serial('id').primaryKey(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull(),
  snapshotJson: jsonb('snapshot_json').$type<Record<string, unknown>>().notNull(),
  changeSummary: text('change_summary').notNull(),
  authorEmail: text('author_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evidenceDocuments = pgTable('evidence_documents', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  fileHash: text('file_hash').notNull(),
  extractedText: text('extracted_text').notNull().default(''),
  extractionStatus: text('extraction_status').notNull().default('completed'),
  errorMessage: text('error_message'),
  pageCount: integer('page_count'),
  extractedClaimsCount: integer('extracted_claims_count').default(0).notNull(),
  uploadedByUid: text('uploaded_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evidenceItems = pgTable('evidence_items', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  associatedDecisionId: text('associated_decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  documentId: text('document_id'),
  title: text('title').notNull(),
  epistemicType: text('epistemic_type').notNull(), // FACT | ASSUMPTION | HYPOTHESIS | RECOMMENDATION
  claimSubcategory: text('claim_subcategory'),
  sourceType: text('source_type').notNull(),
  sourceDocument: text('source_document').notNull(),
  sourceUrl: text('source_url'),
  pageReference: text('page_reference'),
  sourceLimitation: text('source_limitation'),
  publicationDate: text('publication_date').notNull(),
  retrievalDate: text('retrieval_date').notNull(),
  lastVerifiedAt: timestamp('last_verified_at'),
  reviewByDate: text('review_by_date'),
  freshnessPolicyDays: integer('freshness_policy_days').default(180).notNull(),
  extractedClaim: text('extracted_claim').notNull(),
  supportingPassage: text('supporting_passage').notNull(),
  verificationStatus: text('verification_status').notNull(), // verified | unverified | disputed | provisional
  confidenceScore: integer('confidence_score').notNull(),
  confidenceFactorsJson: jsonb('confidence_factors_json').$type<Record<string, number>>().default({}).notNull(),
  reliabilityExplanation: text('reliability_explanation').notNull(),
  extractionModel: text('extraction_model'),
  extractionSourceMode: text('extraction_source_mode'),
  extractionPromptVersion: text('extraction_prompt_version'),
  dependsOnEvidenceIdsJson: jsonb('depends_on_evidence_ids_json').$type<string[]>().default([]).notNull(),
  relatedEntityIdsJson: jsonb('related_entity_ids_json').$type<string[]>().default([]).notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evidenceContradictions = pgTable('evidence_contradictions', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  claimAId: text('claim_a_id').notNull(),
  claimBId: text('claim_b_id').notNull(),
  metricOrTopic: text('metric_or_topic').notNull(),
  description: text('description').notNull(),
  severity: text('severity').notNull().default('high'),
  resolutionStatus: text('resolution_status').notNull().default('unresolved'), // unresolved | qualified | resolved
  resolutionNote: text('resolution_note').default(''),
  resolvedByEmail: text('resolved_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const graphEntities = pgTable('graph_entities', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id'),
  label: text('label').notNull(),
  type: text('type').notNull(),
  value: doublePrecision('value'),
  unit: text('unit'),
  status: text('status'),
  cluster: text('cluster').notNull(),
  confidence: integer('confidence'),
  details: text('details'),
  x: doublePrecision('x'),
  y: doublePrecision('y'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const graphRelationships = pgTable('graph_relationships', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  sourceId: text('source_id').notNull(),
  targetId: text('target_id').notNull(),
  type: text('type').notNull(),
  label: text('label'),
  weight: doublePrecision('weight'),
  isDirectional: boolean('is_directional').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const councilRuns = pgTable('council_runs', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(),
  verdict: text('verdict').notNull().default('Proceed with conditions'),
  consensusScore: integer('consensus_score').notNull(),
  areasOfAgreementJson: jsonb('areas_of_agreement_json').$type<string[]>().default([]).notNull(),
  unresolvedUncertaintiesJson: jsonb('unresolved_uncertainties_json').$type<string[]>().default([]).notNull(),
  disagreementsJson: jsonb('disagreements_json').$type<unknown[]>().default([]).notNull(),
  alternativesJson: jsonb('alternatives_json').$type<unknown[]>().default([]).notNull(),
  synthesizedRecommendation: text('synthesized_recommendation').notNull(),
  findingsJson: jsonb('findings_json').$type<unknown[]>().default([]).notNull(),
  orchestrationStagesJson: jsonb('orchestration_stages_json').$type<unknown[]>().default([]).notNull(),
  tokenUsage: integer('token_usage').notNull().default(0),
  promptTokens: integer('prompt_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
  modelUsed: text('model_used').notNull(),
  promptVersion: text('prompt_version').notNull().default('kairos-council-v2.0'),
  sourceMode: text('source_mode').notNull().default('deterministic_fallback'), // gemini | partial_fallback | deterministic_fallback
  executedByEmail: text('executed_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const simulationRuns = pgTable('simulation_runs', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' }),
  scenarioName: text('scenario_name').notNull(),
  seed: integer('seed').notNull(),
  iterations: integer('iterations').notNull(),
  modelVersion: text('model_version').notNull(),
  paramsJson: jsonb('params_json').$type<Record<string, unknown>>().notNull(),
  correlationsJson: jsonb('correlations_json').$type<Record<string, unknown>>(),
  distributionsJson: jsonb('distributions_json').$type<Record<string, unknown>>(),
  outputJson: jsonb('output_json').$type<Record<string, unknown>>().notNull(),
  createdByEmail: text('created_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dependencyStates = pgTable('dependency_states', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id'),
  variablesJson: jsonb('variables_json').$type<Record<string, unknown>>().notNull(),
  impactLogJson: jsonb('impact_log_json').$type<unknown[]>().default([]).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const approvals = pgTable('approvals', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  decisionTitle: text('decision_title').notNull(),
  decisionVersion: integer('decision_version').notNull().default(1),
  requestedByEmail: text('requested_by_email'),
  approverName: text('approver_name').notNull(),
  approverTitle: text('approver_title').notNull(),
  approverEmail: text('approver_email'),
  status: text('status').notNull().default('pending'), // pending | approved | approved_with_conditions | rejected | deferred
  quorumRequired: integer('quorum_required').default(1).notNull(),
  votesJson: jsonb('votes_json').$type<unknown[]>().default([]).notNull(),
  conditionsImposedJson: jsonb('conditions_imposed_json').$type<string[]>().default([]).notNull(),
  executiveMemo: text('executive_memo').notNull(),
  digitalSignature: text('digital_signature').notNull(),
  approvedAt: text('approved_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const executionTasks = pgTable('execution_tasks', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  owner: text('owner').notNull(),
  deadline: text('deadline').notNull(),
  stage: text('stage').notNull().default('backlog'),
  priority: text('priority').notNull().default('high'),
  progressPercentage: integer('progress_percentage').default(0).notNull(),
  budgetAllocated: doublePrecision('budget_allocated').default(0).notNull(),
  dependenciesJson: jsonb('dependencies_json').$type<string[]>().default([]).notNull(),
  blockersJson: jsonb('blockers_json').$type<string[]>().default([]).notNull(),
  commentsJson: jsonb('comments_json').$type<unknown[]>().default([]).notNull(),
  statusHistoryJson: jsonb('status_history_json').$type<unknown[]>().default([]).notNull(),
  completionEvidence: text('completion_evidence').default(''),
  linkedRecommendation: text('linked_recommendation').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const realityMetrics = pgTable('reality_metrics', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  decisionId: text('decision_id')
    .references(() => decisions.id, { onDelete: 'cascade' })
    .notNull(),
  metricName: text('metric_name').notNull(),
  category: text('category').notNull(),
  predictedValue: doublePrecision('predicted_value').notNull(),
  actualValue: doublePrecision('actual_value').notNull(),
  absoluteError: doublePrecision('absolute_error').notNull(),
  variancePct: doublePrecision('variance_pct'), // nullable when predictedValue === 0
  forecastBias: text('forecast_bias').notNull(),
  unit: text('unit').notNull(),
  observationDate: text('observation_date').notNull(),
  reportingPeriod: text('reporting_period').default('Monthly'),
  source: text('source').default('Internal Telemetry'),
  verificationStatus: text('verification_status').default('verified').notNull(),
  status: text('status').notNull(),
  rootCauseCategory: text('root_cause_category').default('market_conditions'),
  rootCauseAnalysis: text('root_cause_analysis').notNull(),
  assumptionAccuracyRating: integer('assumption_accuracy_rating').notNull(),
  lessonLearned: text('lesson_learned').notNull(),
  recordedByEmail: text('recorded_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // alert | warning | success | info
  title: text('title').notNull(),
  description: text('description').notNull(),
  relatedEntityType: text('related_entity_type'),
  relatedEntityId: text('related_entity_id'),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditEvents = pgTable('audit_events', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  prevHash: text('prev_hash').notNull(),
  eventHash: text('event_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: text('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  activeModel: text('active_model').notNull().default('gemini-4-hydrogen'),
  allowFallback: boolean('allow_fallback').default(true).notNull(),
  requireDualApproval: boolean('require_dual_approval').default(false).notNull(),
  preventSelfApproval: boolean('prevent_self_approval').default(true).notNull(),
  freshnessThresholdDays: integer('freshness_threshold_days').default(180).notNull(),
  categoryFreshnessPoliciesJson: jsonb('category_freshness_policies_json')
    .$type<Record<string, number>>()
    .default({})
    .notNull(),
  updatedByEmail: text('updated_by_email'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const modelConfigHistory = pgTable('model_config_history', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  previousModel: text('previous_model'),
  newModel: text('new_model').notNull(),
  changedByEmail: text('changed_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
