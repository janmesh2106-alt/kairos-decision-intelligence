/**
 * KAIROS v1.0 // Explainable 7-Dimension Decision Intelligence Scorecard
 */

import type {
  CouncilRun,
  Decision,
  DependencyImpactAlert,
  EvidenceContradiction,
  EvidenceItem,
  ExecutionTask,
  RealityMetricTracking,
  SavedSimulationRun,
  ScorecardDimension,
  ScorecardResult,
} from '../types/kairos';

export function evaluateDecisionScorecard(input: {
  decision: Decision;
  evidence: EvidenceItem[];
  contradictions: EvidenceContradiction[];
  councilRun?: CouncilRun | null;
  simulationRuns: SavedSimulationRun[];
  dependencyAlerts?: DependencyImpactAlert[];
  tasks: ExecutionTask[];
  realityMetrics: RealityMetricTracking[];
}): ScorecardResult {
  const { decision, evidence, contradictions, councilRun, simulationRuns, dependencyAlerts = [], tasks, realityMetrics } =
    input;

  const decEvidence = evidence.filter((e) => e.associatedDecisionId === decision.id);
  const decContradictions = contradictions.filter(
    (c) => c.decisionId === decision.id && c.resolutionStatus === 'unresolved'
  );
  const decSims = simulationRuns.filter((s) => s.decisionId === decision.id);
  const decTasks = tasks.filter((t) => t.decisionId === decision.id);
  const decReality = realityMetrics.filter((r) => r.decisionId === decision.id);

  // 1. Problem Clarity (15%)
  let clarityScore = 40;
  if (decision.problemStatement.trim().length > 40) clarityScore += 20;
  if (decision.strategicObjective.trim().length > 20) clarityScore += 15;
  if (decision.constraints.length > 0) clarityScore += 10;
  if (decision.objectives.length > 0) clarityScore += 10;
  if (decision.successCriteria.length > 0) clarityScore += 5;
  clarityScore = Math.min(100, clarityScore);

  // 2. Evidence Verification (20%)
  const verifiedCount = decEvidence.filter((e) => e.verificationStatus === 'verified').length;
  const avgEvidenceConf =
    decEvidence.length > 0
      ? decEvidence.reduce((sum, e) => sum + e.confidenceScore, 0) / decEvidence.length
      : 30;
  const verificationRatio = decEvidence.length > 0 ? verifiedCount / decEvidence.length : 0;
  const evidenceScore = Math.max(
    15,
    Math.min(100, Math.round(avgEvidenceConf * 0.6 + verificationRatio * 40 - decContradictions.length * 10))
  );

  // 3. Assumption Fragility Resilience (15%)
  const assumptionsCount = decEvidence.filter((e) => e.epistemicType === 'ASSUMPTION').length;
  const severeDepShocks = dependencyAlerts.filter((a) => a.level === 'critical').length;
  const fragilityScore = Math.max(
    20,
    Math.min(100, 92 - assumptionsCount * 8 - decContradictions.length * 12 - severeDepShocks * 20)
  );

  // 4. Quantitative Confidence (15%)
  const latestSim = decSims[0];
  const quantScore = latestSim
    ? Math.max(25, Math.min(100, Math.round(latestSim.output.probabilityOfProfitability * 0.85 + 15)))
    : 45;

  // 5. Risk Mitigation Coverage (10%)
  const hardConstraints = decision.constraints.filter((c) => c.isHardConstraint).length;
  const hasRiskFinding = Boolean(councilRun?.findings.some((f) => f.agentRole === 'risk_officer'));
  const riskScore = Math.min(100, 50 + hardConstraints * 12 + (hasRiskFinding ? 26 : 0));

  // 6. Council Alignment (15%)
  const councilScore =
    councilRun && councilRun.status === 'completed' ? Math.max(20, Math.min(100, councilRun.consensusScore)) : 40;

  // 7. Execution Readiness (10%)
  const blockedTasks = decTasks.filter((t) => t.stage === 'blocked' || t.blockers.length > 0).length;
  const executionBase = decTasks.length > 0 ? Math.min(95, 65 + decTasks.length * 5) : 45;
  const realityBonus = decReality.length > 0 ? 5 : 0;
  const executionScore = Math.max(20, Math.min(100, executionBase + realityBonus - blockedTasks * 12));

  const dimensions: ScorecardDimension[] = [
    {
      key: 'problem_clarity',
      label: 'Problem Clarity',
      score: clarityScore,
      weight: 0.15,
      rationale: `${decision.constraints.length} constraints, ${decision.objectives.length} objectives, ${decision.successCriteria.length} criteria defined.`,
      supportingObservations: [
        decision.problemStatement.trim().length > 40 ? 'Problem statement exceeds 40 characters with concrete framing.' : 'Decision title and mandate registered.',
        ...(decision.constraints.length > 0 ? [`${decision.constraints.length} constraint(s) documented.`] : []),
        ...(decision.objectives.length > 0 ? [`${decision.objectives.length} measurable objective(s) specified.`] : []),
      ],
      missingInformation: [
        ...(decision.constraints.length === 0 ? ['No hard or soft constraints recorded.'] : []),
        ...(decision.objectives.length === 0 ? ['No measurable strategic objectives defined.'] : []),
        ...(decision.successCriteria.length === 0 ? ['Success criteria thresholds missing.'] : []),
      ],
      unresolvedRisks: decision.problemStatement.trim().length <= 40 ? ['Brief problem framing may allow scope drift.'] : [],
      requiresHumanReview: decision.constraints.length === 0 || decision.objectives.length === 0,
    },
    {
      key: 'evidence_verification',
      label: 'Evidence Verification',
      score: evidenceScore,
      weight: 0.2,
      rationale: `${verifiedCount}/${decEvidence.length} records verified; ${decContradictions.length} unresolved contradictions.`,
      supportingObservations: [
        `${verifiedCount} of ${decEvidence.length} evidentiary records independently verified.`,
        `Mean epistemic confidence across linked records: ${Math.round(avgEvidenceConf)}%.`,
      ],
      missingInformation: [
        ...(decEvidence.length < 3 ? ['Fewer than 3 evidence claims linked to this decision.'] : []),
        ...(verifiedCount === 0 && decEvidence.length > 0 ? ['Zero claims carry human-verified provenance standing.'] : []),
      ],
      unresolvedRisks: decContradictions.map((c) => `Unresolved contradiction: ${c.metricOrTopic}`),
      requiresHumanReview: decContradictions.length > 0 || verifiedCount < decEvidence.length,
    },
    {
      key: 'assumption_fragility',
      label: 'Assumption Resilience',
      score: fragilityScore,
      weight: 0.15,
      rationale: `${assumptionsCount} unverified/provisional assumptions and ${severeDepShocks} severe dependency cascades.`,
      supportingObservations: [
        `Evaluated against ${dependencyAlerts.length} dependency cascade shock log(s).`,
      ],
      missingInformation: assumptionsCount > 0 ? [`${assumptionsCount} underlying assumption(s) require empirical testing or confirmation.`] : [],
      unresolvedRisks: [
        ...(severeDepShocks > 0 ? [`${severeDepShocks} severe dependency cascade alert(s) threaten feasibility.`] : []),
        ...(decContradictions.length > 0 ? [`${decContradictions.length} unresolved tension(s) weaken assumption integrity.`] : []),
      ],
      requiresHumanReview: severeDepShocks > 0 || assumptionsCount >= 2,
    },
    {
      key: 'quantitative_confidence',
      label: 'Quantitative Confidence',
      score: quantScore,
      weight: 0.15,
      rationale: latestSim
        ? `Latest ${latestSim.scenarioName}: ${latestSim.output.probabilityOfProfitability}% profitability probability.`
        : 'No saved Monte Carlo simulation linked to this decision yet.',
      supportingObservations: latestSim
        ? [
            `Expected NPV $${(latestSim.output.expectedNPV / 1_000_000).toFixed(2)}M (${latestSim.iterations} iterations, seed ${latestSim.seed}).`,
            `P10/P90 range: $${(latestSim.output.p10NPV / 1_000_000).toFixed(2)}M to $${(latestSim.output.p90NPV / 1_000_000).toFixed(2)}M.`,
          ]
        : [],
      missingInformation: !latestSim ? ['Run and persist a Monte Carlo simulation in the Simulation Chamber.'] : [],
      unresolvedRisks:
        latestSim && latestSim.output.probabilityOfProfitability < 65
          ? [`Downside risk elevated (${100 - latestSim.output.probabilityOfProfitability}% probability of negative NPV).`]
          : [],
      requiresHumanReview: !latestSim || latestSim.output.probabilityOfProfitability < 65,
    },
    {
      key: 'risk_mitigation',
      label: 'Risk Mitigation Coverage',
      score: riskScore,
      weight: 0.1,
      rationale: `${hardConstraints} binding constraints and ${hasRiskFinding ? 'Chief Risk Officer review complete' : 'pending Risk Officer audit'}.`,
      supportingObservations: [
        `${hardConstraints} binding hard constraint(s) active.`,
        ...(hasRiskFinding ? ['Chief Risk Officer adversarial & compliance findings logged.'] : []),
      ],
      missingInformation: [
        ...(hardConstraints === 0 ? ['Define at least one binding hard constraint (budget, regulatory, or timeline).'] : []),
        ...(!hasRiskFinding ? ['Run 7-Agent Council to produce Risk Officer mitigation review.'] : []),
      ],
      unresolvedRisks: hardConstraints === 0 ? ['No hard guardrail constraints configured against capital overrun.'] : [],
      requiresHumanReview: hardConstraints === 0 || !hasRiskFinding,
    },
    {
      key: 'council_alignment',
      label: 'Council Alignment',
      score: councilScore,
      weight: 0.15,
      rationale:
        councilRun && councilRun.status === 'completed'
          ? `7-Agent Council consensus at ${councilRun.consensusScore}% (${councilRun.verdict || 'Synthesized'}).`
          : 'Agent Council deliberation has not been executed yet.',
      supportingObservations:
        councilRun && councilRun.status === 'completed'
          ? [
              `Verdict: ${councilRun.verdict || 'Synthesized'} (${councilRun.sourceMode || 'gemini'}).`,
              ...(councilRun.areasOfAgreement?.slice(0, 2) || []),
            ]
          : [],
      missingInformation: !councilRun || councilRun.status !== 'completed' ? ['Execute 7-Agent Council deliberation.'] : [],
      unresolvedRisks: (councilRun?.disagreements || []).map((d) => `Unresolved agent divergence on: ${d.topic}`),
      requiresHumanReview: !councilRun || councilRun.consensusScore < 80 || (councilRun.disagreements?.length || 0) > 0,
    },
    {
      key: 'execution_readiness',
      label: 'Execution Readiness',
      score: executionScore,
      weight: 0.1,
      rationale: `${decTasks.length} tracked milestones (${blockedTasks} with active blockers).`,
      supportingObservations: [
        `${decTasks.length} milestone(s) tracked; ${decReality.length} reality observation(s) logged.`,
      ],
      missingInformation: decTasks.length === 0 ? ['Generate or create execution milestones in Execution Room.'] : [],
      unresolvedRisks: blockedTasks > 0 ? [`${blockedTasks} execution task(s) currently blocked.`] : [],
      requiresHumanReview: decTasks.length === 0 || blockedTasks > 0,
    },
  ];

  const overallScore = Math.round(
    dimensions.reduce((sum, d) => sum + d.score * d.weight, 0)
  );

  const readinessBand: ScorecardResult['readinessBand'] =
    overallScore >= 82
      ? 'Board-Ready'
      : overallScore >= 65
      ? 'Conditional Readiness'
      : overallScore >= 48
      ? 'Needs Evidence'
      : 'High Fragility';

  const topGaps = [...dimensions]
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .filter((d) => d.score < 80)
    .map((d) => `${d.label} (${d.score}/100): ${d.rationale}`);

  return {
    decisionId: decision.id,
    overallScore,
    readinessBand,
    dimensions,
    topGaps,
    calculatedAt: new Date().toISOString(),
  };
}
