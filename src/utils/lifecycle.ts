/**
 * KAIROS v1.0 // Decision Lifecycle State Machine & Governance Rules
 */

import type {
  ApprovalRecord,
  ApprovalVote,
  Decision,
  DecisionStatus,
  SystemSettingsRecord,
} from '../types/kairos';

export const LIFECYCLE_ORDER: DecisionStatus[] = [
  'draft',
  'investigating',
  'simulating',
  'recommended',
  'approved',
  'in_execution',
  'monitored',
  'archived',
];

const ALLOWED_TRANSITIONS: Record<DecisionStatus, DecisionStatus[]> = {
  draft: ['investigating', 'simulating', 'archived'],
  investigating: ['draft', 'simulating', 'recommended', 'archived'],
  simulating: ['investigating', 'recommended', 'archived'],
  recommended: ['investigating', 'simulating', 'approved', 'archived'],
  approved: ['in_execution', 'recommended', 'archived'],
  in_execution: ['monitored', 'approved', 'archived'],
  monitored: ['in_execution', 'archived'],
  archived: ['draft'],
};

export function canTransitionDecisionStatus(from: DecisionStatus, to: DecisionStatus): {
  allowed: boolean;
  reason?: string;
} {
  if (from === to) return { allowed: true };
  const validTargets = ALLOWED_TRANSITIONS[from] || [];
  if (validTargets.includes(to)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Invalid lifecycle transition from "${from}" to "${to}". Allowed next stages: ${validTargets.join(', ')}.`,
  };
}

export function diffDecisionSnapshots(prev: Decision, next: Decision): string[] {
  const fields: (keyof Decision)[] = [
    'title',
    'problemStatement',
    'strategicObjective',
    'capitalAllocation',
    'budget',
    'timeHorizonMonths',
    'riskTolerance',
    'status',
    'decisionOwner',
    'geographicScope',
  ];
  const changed: string[] = [];

  for (const field of fields) {
    if (JSON.stringify(prev[field]) !== JSON.stringify(next[field])) {
      changed.push(String(field));
    }
  }
  if (JSON.stringify(prev.constraints) !== JSON.stringify(next.constraints)) {
    changed.push('constraints');
  }
  if (JSON.stringify(prev.objectives) !== JSON.stringify(next.objectives)) {
    changed.push('objectives');
  }
  if (JSON.stringify(prev.successCriteria) !== JSON.stringify(next.successCriteria)) {
    changed.push('successCriteria');
  }
  return changed;
}

export const MATERIAL_DECISION_FIELDS: string[] = [
  'problemStatement',
  'strategicObjective',
  'capitalAllocation',
  'budget',
  'timeHorizonMonths',
  'riskTolerance',
  'constraints',
  'objectives',
  'successCriteria',
];

export function detectMaterialPostApprovalChange(
  existing: Decision,
  patch: Partial<Decision>
): {
  isPostApproval: boolean;
  hasMaterialChanges: boolean;
  changedFields: string[];
  materialFields: string[];
  impactedAreas: string[];
} {
  const postApprovalStatuses: DecisionStatus[] = ['approved', 'in_execution', 'monitored'];
  const isPostApproval = postApprovalStatuses.includes(existing.status);
  const merged: Decision = { ...existing, ...patch };
  const changedFields = diffDecisionSnapshots(existing, merged);
  const materialFields = changedFields.filter((f) => MATERIAL_DECISION_FIELDS.includes(f));
  const hasMaterialChanges = isPostApproval && materialFields.length > 0;

  const impactedAreas: string[] = [];
  if (hasMaterialChanges) {
    impactedAreas.push('Board Approval & Governance Quorum (prior ratification will be marked superseded)');
    if (
      materialFields.some((f) =>
        ['capitalAllocation', 'budget', 'timeHorizonMonths', 'riskTolerance'].includes(f)
      )
    ) {
      impactedAreas.push('Quantitative Simulation & Capital Sensitivity');
    }
    if (materialFields.some((f) => ['problemStatement', 'strategicObjective', 'constraints', 'objectives'].includes(f))) {
      impactedAreas.push('7-Agent Council Synthesis & Evidence Alignment');
    }
  }

  return {
    isPostApproval,
    hasMaterialChanges,
    changedFields,
    materialFields,
    impactedAreas,
  };
}

export function evaluateApprovalGovernance(params: {
  decisionCreatorUid?: string;
  voterUid: string;
  voterEmail: string;
  existingVotes: ApprovalVote[];
  newVote: ApprovalVote;
  settings: Pick<SystemSettingsRecord, 'preventSelfApproval' | 'requireDualApproval'>;
}): {
  allowed: boolean;
  error?: string;
  updatedVotes: ApprovalVote[];
  resultingStatus: ApprovalRecord['status'];
  quorumRequired: number;
} {
  const { decisionCreatorUid, voterUid, existingVotes, newVote, settings } = params;

  if (
    settings.preventSelfApproval &&
    decisionCreatorUid &&
    decisionCreatorUid === voterUid &&
    (newVote.vote === 'approve' || newVote.vote === 'approve_with_conditions')
  ) {
    return {
      allowed: false,
      error: 'Governance policy prevents decision creators from self-approving their own proposals.',
      updatedVotes: existingVotes,
      resultingStatus: 'pending',
      quorumRequired: settings.requireDualApproval ? 2 : 1,
    };
  }

  const filteredVotes = existingVotes.filter((v) => v.voterUid !== voterUid);
  const updatedVotes = [...filteredVotes, newVote];
  const quorumRequired = settings.requireDualApproval ? 2 : 1;

  const hasRejection = updatedVotes.some((v) => v.vote === 'reject');
  const hasDeferral = updatedVotes.some((v) => v.vote === 'defer');
  const approvalsCount = updatedVotes.filter(
    (v) => v.vote === 'approve' || v.vote === 'approve_with_conditions'
  ).length;
  const hasConditions = updatedVotes.some(
    (v) => v.vote === 'approve_with_conditions' || (v.conditions && v.conditions.length > 0)
  );

  let resultingStatus: ApprovalRecord['status'] = 'pending';
  if (hasRejection) {
    resultingStatus = 'rejected';
  } else if (hasDeferral) {
    resultingStatus = 'deferred';
  } else if (approvalsCount >= quorumRequired) {
    resultingStatus = hasConditions ? 'approved_with_conditions' : 'approved';
  }

  return {
    allowed: true,
    updatedVotes,
    resultingStatus,
    quorumRequired,
  };
}
