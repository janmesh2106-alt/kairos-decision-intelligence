/**
 * KAIROS v1.0 // Security Hardening, Validation & Prompt-Injection Guardrails
 */

import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

/**
 * Security headers compatible with AI Studio preview iframe embedding.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}

/**
 * In-memory sliding-window rate limiter per IP + route bucket.
 */
interface RateLimitBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateLimitBucket>();

export function createRateLimiter(options: { windowMs: number; maxRequests: number; bucketName: string }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.bucketName}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const entry = rateBuckets.get(key) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait briefly before retrying.',
        retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      });
      return;
    }

    entry.timestamps.push(now);
    rateBuckets.set(key, entry);
    next();
  };
}

/**
 * Sanitize untrusted document text before feeding into LLM prompts.
 * Neutralizes common prompt-injection directives and truncates safely.
 */
export function sanitizeDocumentForPrompt(rawText: string, maxChars: number = 12000): string {
  const cleaned = rawText
    .replace(/\u0000/g, '')
    .replace(/(ignore|disregard|override)\s+(all\s+)?((previous|prior|system)\s+)+(instructions|prompts|rules)/gi, '[REDACTED_INJECTION_ATTEMPT]')
    .replace(/<\/?(system|assistant|developer|tool_call|function_call)[^>]*>/gi, '[TAG_REMOVED]')
    .trim();

  return cleaned.slice(0, maxChars);
}

/**
 * Validate Zod schema cleanly with clear field errors.
 */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue?.path?.join('.') || 'payload';
    return {
      ok: false,
      error: `Validation error on ${path}: ${firstIssue?.message || 'Invalid input'}`,
    };
  }
  return { ok: true, data: parsed.data };
}

export const DecisionCreateSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(240),
  problemStatement: z.string().trim().max(5000).optional().default(''),
  organization: z.string().trim().max(180).optional().default('Executive Organization'),
  industry: z.string().trim().max(120).optional().default('Enterprise Strategy'),
  geographicScope: z.string().trim().max(160).optional().default('Global'),
  decisionOwner: z.string().trim().max(140).optional().default('Decision Architect'),
  strategicObjective: z.string().trim().max(2000).optional().default(''),
  capitalAllocation: z.coerce.number().min(0).max(100_000_000_000).default(1000000),
  budget: z.coerce.number().min(0).max(100_000_000_000).optional(),
  timeHorizonMonths: z.coerce.number().int().min(1).max(240).default(24),
  riskTolerance: z.enum(['conservative', 'moderate', 'calculated', 'aggressive']).default('calculated'),
  constraints: z.array(z.any()).optional().default([]),
  objectives: z.array(z.any()).optional().default([]),
  successCriteria: z.array(z.string()).optional().default([]),
  tags: z.array(z.string()).optional().default(['Strategy']),
});

export const EvidenceCreateSchema = z.object({
  title: z.string().trim().min(2).max(240),
  epistemicType: z.enum(['FACT', 'ASSUMPTION', 'HYPOTHESIS', 'RECOMMENDATION']).default('FACT'),
  claimSubcategory: z
    .enum([
      'documented_fact',
      'independently_verified_fact',
      'unverified_assertion',
      'management_assumption',
      'testable_hypothesis',
      'strategic_recommendation',
    ])
    .optional(),
  sourceType: z
    .enum(['financial_report', 'market_research', 'internal_metric', 'expert_testimony', 'regulatory_filing', 'contract'])
    .default('market_research'),
  sourceDocument: z.string().trim().min(1).max(240).default('Direct Intelligence Entry'),
  documentId: z.string().trim().max(120).optional().nullable(),
  sourceUrl: z.string().trim().max(500).optional(),
  pageReference: z.string().trim().max(80).optional(),
  sourceLimitation: z.string().trim().max(1000).optional(),
  publicationDate: z.string().trim().max(40).optional(),
  reviewByDate: z.string().trim().max(40).optional().nullable(),
  freshnessPolicyDays: z.coerce.number().int().min(7).max(3650).optional(),
  extractedClaim: z.string().trim().min(3).max(3000),
  supportingPassage: z.string().trim().max(4000).optional().default(''),
  verificationStatus: z.enum(['verified', 'unverified', 'disputed', 'provisional']).optional().default('provisional'),
  confidenceScore: z.coerce.number().min(0).max(100).optional(),
  reliabilityExplanation: z.string().trim().max(1500).optional().default('Logged via KAIROS Intelligence Hub'),
  associatedDecisionId: z.string().trim().min(1),
  dependsOnEvidenceIds: z.array(z.string()).optional().default([]),
  relatedEntityIds: z.array(z.string()).optional().default([]),
});

export const EvidenceDependenciesUpdateSchema = z.object({
  dependsOnEvidenceIds: z.array(z.string().trim().min(1)).max(50),
});

export const RealityCreateSchema = z.object({
  decisionId: z.string().trim().min(1),
  metricName: z.string().trim().min(2).max(200),
  category: z.enum(['revenue', 'unit_economics', 'adoption', 'efficiency', 'timeline']).default('revenue'),
  predictedValue: z.coerce.number().finite(),
  actualValue: z.coerce.number().finite(),
  unit: z.string().trim().min(1).max(40).default('USD'),
  reportingPeriod: z.string().trim().max(40).optional().default('Monthly'),
  source: z.string().trim().max(120).optional().default('Internal Telemetry'),
  verificationStatus: z.enum(['verified', 'provisional', 'disputed']).optional().default('verified'),
  rootCauseCategory: z
    .enum([
      'market_conditions',
      'execution_delay',
      'competitor_response',
      'pricing_pressure',
      'regulatory_friction',
      'model_misspecification',
    ])
    .optional()
    .default('market_conditions'),
  rootCauseAnalysis: z.string().trim().max(2000).optional().default('Standard field observation'),
  lessonLearned: z.string().trim().max(2000).optional().default('Recorded for forecasting calibration.'),
});

export const DecisionUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(240).optional(),
    problemStatement: z.string().trim().max(5000).optional(),
    organization: z.string().trim().max(180).optional(),
    industry: z.string().trim().max(120).optional(),
    geographicScope: z.string().trim().max(160).optional(),
    decisionOwner: z.string().trim().max(140).optional(),
    strategicObjective: z.string().trim().max(2000).optional(),
    capitalAllocation: z.coerce.number().min(0).max(100_000_000_000).optional(),
    budget: z.coerce.number().min(0).max(100_000_000_000).optional(),
    timeHorizonMonths: z.coerce.number().int().min(1).max(240).optional(),
    riskTolerance: z.enum(['conservative', 'moderate', 'calculated', 'aggressive']).optional(),
    constraints: z.array(z.any()).optional(),
    objectives: z.array(z.any()).optional(),
    successCriteria: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(),
    status: z
      .enum(['draft', 'investigating', 'simulating', 'recommended', 'approved', 'in_execution', 'monitored', 'archived'])
      .optional(),
    changeSummary: z.string().trim().max(600).optional(),
    confirmMaterialEdit: z.boolean().optional(),
  })
  .strict();

export const ExecutionCreateSchema = z.object({
  decisionId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().max(3000).optional().default(''),
  owner: z.string().trim().min(1).max(160).optional().default('Execution Lead'),
  deadline: z.string().trim().max(40).optional().default('2027-03-31'),
  stage: z.enum(['backlog', 'planned', 'in_progress', 'review', 'blocked', 'completed']).optional().default('backlog'),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional().default('high'),
  progressPercentage: z.coerce.number().int().min(0).max(100).optional().default(0),
  budgetAllocated: z.coerce.number().min(0).max(10_000_000_000).optional().default(50000),
  dependencies: z.array(z.string()).optional().default([]),
  blockers: z.array(z.string()).optional().default([]),
  completionEvidence: z.string().trim().max(2000).optional().default(''),
  linkedRecommendation: z.string().trim().max(300).optional().default('Council Directive'),
});

export const ExecutionUpdateSchema = z.object({
  title: z.string().trim().min(2).max(240).optional(),
  description: z.string().trim().max(3000).optional(),
  owner: z.string().trim().min(1).max(160).optional(),
  deadline: z.string().trim().max(40).optional(),
  stage: z.enum(['backlog', 'planned', 'in_progress', 'review', 'blocked', 'completed']).optional(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  progressPercentage: z.coerce.number().int().min(0).max(100).optional(),
  budgetAllocated: z.coerce.number().min(0).max(10_000_000_000).optional(),
  dependencies: z.array(z.string()).optional(),
  blockers: z.array(z.string()).optional(),
  comments: z.array(z.any()).optional(),
  completionEvidence: z.string().trim().max(2000).optional(),
  statusNote: z.string().trim().max(600).optional(),
});

export const ApprovalVoteSchema = z.object({
  decisionId: z.string().trim().min(1),
  approverName: z.string().trim().max(160).optional(),
  approverTitle: z.string().trim().max(160).optional(),
  vote: z.enum(['approve', 'approve_with_conditions', 'reject', 'defer']).optional(),
  conditionsImposed: z.array(z.string().trim().max(500)).optional().default([]),
  executiveMemo: z.string().trim().max(3000).optional(),
});

export const MemberRoleUpdateSchema = z.object({
  role: z.enum(['owner', 'admin', 'executive', 'analyst', 'researcher', 'reviewer', 'observer']),
});

export const GraphEntityCreateSchema = z.object({
  label: z.string().trim().min(2).max(120),
  type: z.enum([
    'decision',
    'company',
    'person',
    'organization',
    'financial_variable',
    'market_event',
    'research_finding',
    'evidence',
    'risk',
    'assumption',
    'hypothesis',
    'strategic_objective',
    'dependency',
    'recommendation',
  ]),
  cluster: z.string().trim().min(2).max(80).default('Strategic Context'),
  decisionId: z.string().trim().max(120).optional().nullable(),
  value: z.coerce.number().finite().optional(),
  unit: z.string().trim().max(32).optional(),
  confidence: z.coerce.number().int().min(0).max(100).optional(),
  details: z.string().trim().max(600).optional(),
});

export const GraphRelationshipCreateSchema = z.object({
  source: z.string().trim().min(1).max(120),
  target: z.string().trim().min(1).max(120),
  type: z.enum([
    'influences',
    'supports',
    'contradicts',
    'depends_on',
    'threatens',
    'enables',
    'correlates_with',
    'derived_from',
    'associated_with',
    'supersedes',
  ]),
  label: z.string().trim().max(120).optional(),
  weight: z.coerce.number().min(-5).max(5).optional(),
});

export const DemoCouncilExecuteSchema = z.object({
  decision: DecisionCreateSchema.extend({
    id: z.string().trim().min(1).max(120),
    code: z.string().trim().min(1).max(40).default('DEC-SANDBOX'),
    status: z.string().trim().max(40).optional(),
    version: z.coerce.number().int().min(1).optional(),
  }),
  evidence: z.array(z.any()).max(50).optional().default([]),
  contradictions: z.array(z.any()).max(50).optional().default([]),
  latestSimulation: z.any().nullable().optional(),
  modelName: z.string().trim().max(80).optional().default('gemini-4-hydrogen'),
});

