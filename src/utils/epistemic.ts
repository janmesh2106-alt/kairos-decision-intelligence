/**
 * KAIROS v1.0 // Epistemic Provenance, 6-Factor Confidence, Dependency Concentration,
 * Contradiction Detection, Reality Calibration & What-Changed Engine
 */

import type {
  CalibrationSummary,
  ClaimSubcategory,
  ConfidenceFactors,
  Decision,
  DependencyImpactAlert,
  EpistemicClassification,
  EvidenceContradiction,
  EvidenceDependencyConcentration,
  EvidenceDependencyEdge,
  EvidenceDependencyGraphSummary,
  EvidenceItem,
  InstitutionalLesson,
  RealityMetricTracking,
  RootCauseCategory,
  SavedSimulationRun,
  WhatChangedAlert,
} from '../types/kairos';

const SOURCE_CREDIBILITY_WEIGHTS: Record<EvidenceItem['sourceType'], number> = {
  regulatory_filing: 95,
  financial_report: 92,
  internal_metric: 88,
  contract: 86,
  market_research: 80,
  expert_testimony: 68,
};

export const DEFAULT_CATEGORY_FRESHNESS_DAYS: Record<EvidenceItem['sourceType'], number> = {
  regulatory_filing: 180,
  financial_report: 120,
  internal_metric: 60,
  contract: 365,
  market_research: 180,
  expert_testimony: 90,
};

export function resolveFreshnessPolicyDays(
  sourceType: EvidenceItem['sourceType'],
  itemPolicyDays?: number | null,
  workspaceDefaultDays?: number | null,
  categoryPolicies?: Partial<Record<EvidenceItem['sourceType'], number>> | null
): number {
  if (typeof itemPolicyDays === 'number' && itemPolicyDays > 0) {
    return itemPolicyDays;
  }
  const catOverride = categoryPolicies?.[sourceType];
  if (typeof catOverride === 'number' && catOverride > 0) {
    return catOverride;
  }
  if (typeof workspaceDefaultDays === 'number' && workspaceDefaultDays > 0) {
    return workspaceDefaultDays;
  }
  return DEFAULT_CATEGORY_FRESHNESS_DAYS[sourceType] ?? 180;
}

export function evaluateFreshness(
  publicationDate: string,
  policyDays: number = 180,
  referenceDate: Date = new Date(),
  reviewByDate?: string | null
): { isStale: boolean; daysSincePublication: number; reviewExpired: boolean } {
  const parsed = Date.parse(publicationDate);
  const days = Number.isNaN(parsed)
    ? 0
    : Math.floor(Math.max(0, referenceDate.getTime() - parsed) / (1000 * 60 * 60 * 24));

  let reviewExpired = false;
  if (reviewByDate) {
    const reviewParsed = Date.parse(reviewByDate);
    if (!Number.isNaN(reviewParsed) && referenceDate.getTime() > reviewParsed) {
      reviewExpired = true;
    }
  }

  return {
    isStale: days > policyDays || reviewExpired,
    daysSincePublication: days,
    reviewExpired,
  };
}

function normalizeLexicalText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.%$\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function verifyPassageGrounding(
  sourceText: string,
  supportingPassage: string
): { grounded: boolean; matchScore: number } {
  const cleanSource = normalizeLexicalText(sourceText || '');
  const cleanPassage = normalizeLexicalText(supportingPassage || '');

  if (!cleanPassage || cleanPassage.length < 10) {
    return { grounded: false, matchScore: 20 };
  }
  if (!cleanSource) {
    return { grounded: true, matchScore: 82 };
  }

  if (cleanSource.includes(cleanPassage)) {
    return { grounded: true, matchScore: 98 };
  }

  const passageTokens = cleanPassage.split(' ').filter((w) => w.length >= 3 || /\d/.test(w));
  if (passageTokens.length === 0) {
    return { grounded: false, matchScore: 30 };
  }

  const sourceTokenSet = new Set(cleanSource.split(' '));
  let matched = 0;
  for (const tok of passageTokens) {
    if (sourceTokenSet.has(tok)) matched++;
  }
  const ratio = matched / passageTokens.length;
  const matchScore = Math.round(ratio * 100);
  return {
    grounded: ratio >= 0.65,
    matchScore,
  };
}

export function classifyClaimEpistemicState(input: {
  epistemicType: EpistemicClassification;
  claimSubcategory?: ClaimSubcategory | null;
  verificationStatus?: EvidenceItem['verificationStatus'];
  extractedClaim: string;
  supportingPassage: string;
  sourceText?: string;
  sourceLimitation?: string | null;
  isAiExtracted?: boolean;
}): {
  epistemicType: EpistemicClassification;
  claimSubcategory: ClaimSubcategory;
  verificationStatus: EvidenceItem['verificationStatus'];
  extractionReliability: number;
  sourceLimitation?: string;
} {
  const isAi = Boolean(input.isAiExtracted);
  const grounding = input.sourceText
    ? verifyPassageGrounding(input.sourceText, input.supportingPassage)
    : {
        grounded: (input.supportingPassage || '').trim().length >= 16,
        matchScore: (input.supportingPassage || '').trim().length >= 16 ? 85 : 52,
      };

  let epistemicType: EpistemicClassification = input.epistemicType;
  let verificationStatus: EvidenceItem['verificationStatus'] = input.verificationStatus || 'provisional';
  let sourceLimitation = input.sourceLimitation?.trim() || undefined;
  let extractionReliability = grounding.matchScore;

  // Rule 4.2: Never auto-mark AI-extracted claims as human-verified.
  if (isAi && verificationStatus === 'verified') {
    verificationStatus = epistemicType === 'FACT' ? 'provisional' : 'unverified';
  }

  if (input.sourceText && !grounding.grounded) {
    if (epistemicType === 'FACT') {
      epistemicType = 'ASSUMPTION';
    }
    verificationStatus = 'unverified';
    extractionReliability = Math.max(28, Math.min(55, grounding.matchScore));
    const note = 'Supporting passage could not be lexically verified verbatim in the source excerpt; downgraded from verified/fact standing.';
    sourceLimitation = sourceLimitation ? `${sourceLimitation} ${note}` : note;
  }

  let claimSubcategory: ClaimSubcategory;
  if (input.claimSubcategory) {
    claimSubcategory = input.claimSubcategory;
  } else if (epistemicType === 'FACT') {
    claimSubcategory =
      !isAi && verificationStatus === 'verified'
        ? 'independently_verified_fact'
        : grounding.grounded
        ? 'documented_fact'
        : 'unverified_assertion';
  } else if (epistemicType === 'ASSUMPTION') {
    claimSubcategory = grounding.grounded ? 'management_assumption' : 'unverified_assertion';
  } else if (epistemicType === 'HYPOTHESIS') {
    claimSubcategory = 'testable_hypothesis';
  } else {
    claimSubcategory = 'strategic_recommendation';
  }

  if (!grounding.grounded && epistemicType === 'ASSUMPTION') {
    claimSubcategory = 'unverified_assertion';
  }

  return {
    epistemicType,
    claimSubcategory,
    verificationStatus,
    extractionReliability,
    sourceLimitation,
  };
}

export function calculateConfidenceScore(
  item: Pick<
    EvidenceItem,
    | 'sourceType'
    | 'publicationDate'
    | 'freshnessPolicyDays'
    | 'verificationStatus'
    | 'dependsOnEvidenceIds'
    | 'reviewByDate'
  >,
  contradictionsCount: number = 0,
  referenceDate: Date = new Date(),
  extractionReliability: number = 85
): ConfidenceFactors {
  const sourceCredibility = SOURCE_CREDIBILITY_WEIGHTS[item.sourceType] ?? 75;
  const corroboration = Math.min(100, 60 + (item.dependsOnEvidenceIds?.length ?? 0) * 15);
  const freshness = evaluateFreshness(
    item.publicationDate,
    item.freshnessPolicyDays ?? DEFAULT_CATEGORY_FRESHNESS_DAYS[item.sourceType] ?? 180,
    referenceDate,
    item.reviewByDate
  );

  // Recency decay over 365 days; additional decay if review-by date expired
  const baseRecency = Math.max(35, Math.round(100 - (freshness.daysSincePublication / 365) * 45));
  const recency = freshness.reviewExpired ? Math.max(25, baseRecency - 15) : baseRecency;

  const safeExtraction = Math.max(25, Math.min(100, Math.round(extractionReliability)));

  let verificationBonus = 0;
  if (item.verificationStatus === 'verified') verificationBonus = 12;
  else if (item.verificationStatus === 'provisional') verificationBonus = -4;
  else if (item.verificationStatus === 'unverified') verificationBonus = -12;
  else if (item.verificationStatus === 'disputed') verificationBonus = -22;

  const contradictionPenalty = Math.min(35, contradictionsCount * 15);

  const weighted =
    sourceCredibility * 0.38 +
    corroboration * 0.2 +
    recency * 0.25 +
    safeExtraction * 0.17 +
    verificationBonus -
    contradictionPenalty;
  const computedScore = Math.max(5, Math.min(99, Math.round(weighted)));

  return {
    sourceCredibility,
    corroboration,
    recency,
    extractionReliability: safeExtraction,
    verificationBonus,
    contradictionPenalty,
    computedScore,
  };
}

export function formatConfidenceExplanation(factors: ConfidenceFactors): string {
  const parts = [
    `Source credibility ${factors.sourceCredibility}/100`,
    `corroboration ${factors.corroboration}/100`,
    `recency ${factors.recency}/100`,
    `grounding reliability ${factors.extractionReliability}/100`,
    `verification delta ${factors.verificationBonus >= 0 ? '+' : ''}${factors.verificationBonus}`,
  ];
  if (factors.contradictionPenalty > 0) {
    parts.push(`contradiction penalty -${factors.contradictionPenalty}`);
  }
  return `Computed ${factors.computedScore}% from ${parts.join(', ')}.`;
}

function extractNumericSignals(text: string): { value: number; unitHint: string }[] {
  const matches = text.match(/(\$?\d+(?:,\d{3})*(?:\.\d+)?\s*(?:%|mo|months|m|k|b|million)?)/gi) || [];
  return matches
    .map((m) => {
      const cleaned = m.replace(/[$,]/g, '').trim();
      const num = parseFloat(cleaned);
      const unitHint = cleaned.replace(/[0-9.\s]/g, '').toLowerCase();
      return { value: num, unitHint };
    })
    .filter((s) => !Number.isNaN(s.value));
}

function tokenizeKeywords(text: string): Set<string> {
  const stopwords = new Set([
    'the',
    'and',
    'for',
    'with',
    'that',
    'this',
    'will',
    'from',
    'into',
    'within',
    'about',
    'more',
    'than',
    'under',
    'over',
    'across',
    'report',
    'study',
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stopwords.has(w))
  );
}

/**
 * Deterministically detects quantitative divergences, polarity/assumption-vs-fact conflicts,
 * and outdated-vs-fresh evidentiary contradictions for the same decision.
 */
export function detectContradictions(
  items: EvidenceItem[],
  decisionId: string,
  referenceDate: Date = new Date()
): Omit<EvidenceContradiction, 'id' | 'createdAt'>[] {
  const scoped = items.filter((i) => i.associatedDecisionId === decisionId);
  const detected: Omit<EvidenceContradiction, 'id' | 'createdAt'>[] = [];

  for (let i = 0; i < scoped.length; i++) {
    for (let j = i + 1; j < scoped.length; j++) {
      const a = scoped[i];
      const b = scoped[j];
      const tokensA = tokenizeKeywords(`${a.title} ${a.extractedClaim}`);
      const tokensB = tokenizeKeywords(`${b.title} ${b.extractedClaim}`);
      const shared = [...tokensA].filter((t) => tokensB.has(t));

      if (shared.length < 2) continue;

      const numsA = extractNumericSignals(a.extractedClaim);
      const numsB = extractNumericSignals(b.extractedClaim);

      let numericConflict = false;
      for (const na of numsA) {
        for (const nb of numsB) {
          if (na.unitHint === nb.unitHint && na.value > 0 && nb.value > 0) {
            const ratio = Math.max(na.value, nb.value) / Math.min(na.value, nb.value);
            if (ratio >= 1.35) {
              numericConflict = true;
            }
          }
        }
      }

      const textA = a.extractedClaim.toLowerCase();
      const textB = b.extractedClaim.toLowerCase();
      const positivePattern = /(fast|shorten|reduce|lower|grow|exceed|accelerate|approve|minimal|flat)/;
      const negativePattern = /(delay|reject|slash|discount|compress|exceed\s+14|slower|risk|decline|tighten|barrier|obstacle)/;
      const polarityConflict =
        (positivePattern.test(textA) && negativePattern.test(textB)) ||
        (positivePattern.test(textB) && negativePattern.test(textA)) ||
        (a.epistemicType === 'ASSUMPTION' && b.epistemicType === 'FACT' && (numericConflict || b.title.toLowerCase().includes('challenge') || negativePattern.test(textB))) ||
        (b.epistemicType === 'ASSUMPTION' && a.epistemicType === 'FACT' && (numericConflict || a.title.toLowerCase().includes('challenge') || negativePattern.test(textA)));

      // Outdated vs fresh evidence tension on the same topic
      const freshA = evaluateFreshness(a.publicationDate, a.freshnessPolicyDays ?? 180, referenceDate, a.reviewByDate);
      const freshB = evaluateFreshness(b.publicationDate, b.freshnessPolicyDays ?? 180, referenceDate, b.reviewByDate);
      const ageGapDays = Math.abs(freshA.daysSincePublication - freshB.daysSincePublication);
      const staleVsFreshConflict =
        ((freshA.isStale && !freshB.isStale) || (freshB.isStale && !freshA.isStale)) &&
        ageGapDays >= 120 &&
        (numericConflict || textA !== textB);

      if (numericConflict || polarityConflict || staleVsFreshConflict) {
        const isAssumptionVsFact =
          (a.epistemicType === 'ASSUMPTION' && b.epistemicType === 'FACT') ||
          (b.epistemicType === 'ASSUMPTION' && a.epistemicType === 'FACT');

        let description: string;
        let severity: EvidenceContradiction['severity'] = 'medium';

        if (numericConflict && isAssumptionVsFact) {
          description = `Management assumption diverges quantitatively from empirical fact on (${shared.slice(0, 3).join(', ')}): "${a.title}" vs "${b.title}".`;
          severity = 'critical';
        } else if (numericConflict) {
          description = `Quantitative divergence detected on shared subject (${shared.slice(0, 3).join(', ')}): "${a.title}" vs "${b.title}".`;
          severity = 'high';
        } else if (staleVsFreshConflict && !polarityConflict) {
          description = `Outdated vs fresh evidence divergence (${ageGapDays}d gap) on (${shared.slice(0, 3).join(', ')}): "${a.title}" (${a.publicationDate}) vs "${b.title}" (${b.publicationDate}).`;
          severity = 'medium';
        } else {
          description = `Epistemic tension detected between "${a.title}" (${a.epistemicType}) and "${b.title}" (${b.epistemicType}).`;
          severity = isAssumptionVsFact ? 'high' : 'medium';
        }

        detected.push({
          decisionId,
          claimAId: a.id,
          claimBId: b.id,
          claimATitle: a.title,
          claimBTitle: b.title,
          claimAClaim: a.extractedClaim,
          claimBClaim: b.extractedClaim,
          claimASource: a.sourceDocument,
          claimBSource: b.sourceDocument,
          metricOrTopic: shared.slice(0, 3).join(' / '),
          description,
          severity,
          resolutionStatus: 'unresolved',
          resolutionNote: '',
        });
      }
    }
  }

  return detected;
}

/**
 * Analyzes directed claim-to-claim evidence dependencies, detects circular dependencies,
 * and flags single-point unverified assumption concentration risks.
 */
export function analyzeEvidenceDependencies(items: EvidenceItem[]): EvidenceDependencyGraphSummary {
  const byId = new Map(items.map((item) => [item.id, item]));
  const edges: EvidenceDependencyEdge[] = [];
  const dependentsMap = new Map<string, Set<string>>();

  for (const item of items) {
    for (const targetId of item.dependsOnEvidenceIds || []) {
      const target = byId.get(targetId);
      if (!target || target.id === item.id) continue;
      edges.push({
        fromId: item.id,
        toId: target.id,
        fromTitle: item.title,
        toTitle: target.title,
        toEpistemicType: target.epistemicType,
        toVerificationStatus: target.verificationStatus,
      });
      const existingSet = dependentsMap.get(target.id) || new Set<string>();
      existingSet.add(item.id);
      dependentsMap.set(target.id, existingSet);
    }
  }

  // Detect cycles via DFS
  const cycles: string[][] = [];
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const stack: string[] = [];

  function dfs(nodeId: string) {
    visited.add(nodeId);
    onStack.add(nodeId);
    stack.push(nodeId);

    const node = byId.get(nodeId);
    for (const nextId of node?.dependsOnEvidenceIds || []) {
      if (!byId.has(nextId)) continue;
      if (!visited.has(nextId)) {
        dfs(nextId);
      } else if (onStack.has(nextId)) {
        const idx = stack.indexOf(nextId);
        if (idx >= 0) {
          cycles.push([...stack.slice(idx), nextId]);
        }
      }
    }

    stack.pop();
    onStack.delete(nodeId);
  }

  for (const item of items) {
    if (!visited.has(item.id)) {
      dfs(item.id);
    }
  }

  // Single-point assumption or unverified-claim concentration risk
  const concentrations: EvidenceDependencyConcentration[] = [];
  for (const [targetId, directDependents] of dependentsMap.entries()) {
    const target = byId.get(targetId);
    if (!target) continue;
    const isUnverifiedOrAssumption =
      target.epistemicType === 'ASSUMPTION' ||
      target.verificationStatus === 'unverified' ||
      target.verificationStatus === 'disputed' ||
      target.verificationStatus === 'provisional';

    if (isUnverifiedOrAssumption && directDependents.size >= 2) {
      const depIds = [...directDependents];
      concentrations.push({
        assumptionId: target.id,
        assumptionTitle: target.title,
        epistemicType: target.epistemicType,
        verificationStatus: target.verificationStatus,
        dependentCount: depIds.length,
        dependentIds: depIds,
        dependentTitles: depIds.map((id) => byId.get(id)?.title || id),
        riskLevel:
          depIds.length >= 3 ||
          target.verificationStatus === 'unverified' ||
          target.verificationStatus === 'disputed'
            ? 'critical'
            : 'warning',
      });
    }
  }

  const ungroundedClaimIds = items
    .filter(
      (i) =>
        i.verificationStatus === 'unverified' ||
        i.claimSubcategory === 'unverified_assertion' ||
        (i.supportingPassage || '').trim().length < 10
    )
    .map((i) => i.id);

  return {
    edges,
    concentrations,
    cycles,
    ungroundedClaimIds,
  };
}

/**
 * Zero-denominator-safe error and bias calculation for Reality Monitor observations.
 */
export function computeRealityObservationMetrics(predictedValue: number, actualValue: number): {
  absoluteError: number;
  variancePct: number | null;
  forecastBias: 'optimistic' | 'conservative' | 'calibrated';
  status: RealityMetricTracking['status'];
  assumptionAccuracyRating: number;
} {
  const absoluteError = Math.round(Math.abs(actualValue - predictedValue) * 100) / 100;
  const variancePct =
    predictedValue !== 0
      ? Math.round(((actualValue - predictedValue) / Math.abs(predictedValue)) * 1000) / 10
      : null;

  let forecastBias: 'optimistic' | 'conservative' | 'calibrated' = 'calibrated';
  if (variancePct !== null) {
    if (variancePct < -8) forecastBias = 'optimistic';
    else if (variancePct > 8) forecastBias = 'conservative';
  } else if (actualValue !== predictedValue) {
    forecastBias = actualValue < predictedValue ? 'optimistic' : 'conservative';
  }

  let status: RealityMetricTracking['status'] = 'on_track';
  if (variancePct === null) {
    status = absoluteError === 0 ? 'on_track' : 'deviated';
  } else if (Math.abs(variancePct) <= 10) {
    status = 'on_track';
  } else if (variancePct > 10) {
    status = 'outperforming';
  } else {
    status = 'underperforming';
  }

  const penalty = variancePct !== null ? Math.abs(variancePct) : Math.min(70, absoluteError * 10);
  const assumptionAccuracyRating = Math.max(15, Math.min(100, Math.round(100 - penalty)));

  return {
    absoluteError,
    variancePct,
    forecastBias,
    status,
    assumptionAccuracyRating,
  };
}

export function summarizeCalibration(metrics: RealityMetricTracking[]): CalibrationSummary {
  if (metrics.length === 0) {
    return {
      totalObservations: 0,
      meanAbsoluteError: 0,
      meanAccuracyScore: 0,
      optimisticCount: 0,
      conservativeCount: 0,
      calibratedCount: 0,
      dominantBias: 'calibrated',
      trendDirection: 'insufficient_trend',
      calibrationRecommendation: 'Log post-decision actual observations to begin empirical model calibration.',
    };
  }

  const totalAbsErr = metrics.reduce(
    (sum, m) => sum + (m.absoluteError ?? Math.abs(m.actualValue - m.predictedValue)),
    0
  );
  const meanAbsoluteError = Math.round((totalAbsErr / metrics.length) * 100) / 100;
  const meanAccuracyScore = Math.round(
    metrics.reduce((sum, m) => sum + m.assumptionAccuracyRating, 0) / metrics.length
  );

  let optimisticCount = 0;
  let conservativeCount = 0;
  let calibratedCount = 0;

  for (const m of metrics) {
    const bias = m.forecastBias ?? computeRealityObservationMetrics(m.predictedValue, m.actualValue).forecastBias;
    if (bias === 'optimistic') optimisticCount++;
    else if (bias === 'conservative') conservativeCount++;
    else calibratedCount++;
  }

  let dominantBias: CalibrationSummary['dominantBias'] = 'calibrated';
  if (optimisticCount > conservativeCount && optimisticCount > calibratedCount) {
    dominantBias = 'optimistic';
  } else if (conservativeCount > optimisticCount && conservativeCount > calibratedCount) {
    dominantBias = 'conservative';
  }

  // Chronological trend verification: require >= 3 observations ordered by observationDate
  let trendDirection: CalibrationSummary['trendDirection'] = 'insufficient_trend';
  if (metrics.length >= 3) {
    const ordered = [...metrics].sort(
      (a, b) => Date.parse(a.observationDate || '') - Date.parse(b.observationDate || '')
    );
    const errors = ordered.map((m) =>
      m.variancePct !== null ? Math.abs(m.variancePct) : m.absoluteError ?? Math.abs(m.actualValue - m.predictedValue)
    );
    const mid = Math.floor(errors.length / 2);
    const earlyAvg = errors.slice(0, mid).reduce((s, e) => s + e, 0) / Math.max(1, mid);
    const lateAvg = errors.slice(mid).reduce((s, e) => s + e, 0) / Math.max(1, errors.length - mid);
    if (lateAvg <= earlyAvg - 3) {
      trendDirection = 'improving';
    } else if (lateAvg >= earlyAvg + 3) {
      trendDirection = 'diverging';
    } else {
      trendDirection = 'stable';
    }
  }

  const calibrationRecommendation =
    dominantBias === 'optimistic'
      ? 'Historical forecasts show systematic optimism bias. Apply -12% haircut to growth or +15% CAC buffer in upcoming simulations.'
      : dominantBias === 'conservative'
      ? 'Forecasts lean conservative versus observed execution. Review upside sensitivity bands in Bull Case scenarios.'
      : 'Forecasting calibration is balanced within +/-10% empirical tolerance.';

  return {
    totalObservations: metrics.length,
    meanAbsoluteError,
    meanAccuracyScore,
    optimisticCount,
    conservativeCount,
    calibratedCount,
    dominantBias,
    trendDirection,
    calibrationRecommendation,
  };
}

/**
 * Surfaces institutional lessons from prior historical decisions with overlapping industry,
 * tags, or strategic domain to improve cross-decision learning.
 */
export function extractInstitutionalLessons(
  decisions: Decision[],
  metrics: RealityMetricTracking[],
  activeDecision?: Decision | null
): InstitutionalLesson[] {
  const activeTags = new Set((activeDecision?.tags || []).map((t) => t.toLowerCase()));
  const activeIndustry = (activeDecision?.industry || '').toLowerCase();

  return decisions
    .filter((d) => !activeDecision || d.id !== activeDecision.id)
    .map((d) => {
      const decMetrics = metrics.filter((m) => m.decisionId === d.id);
      if (decMetrics.length === 0) return null;

      const matchedDimensions: string[] = [];
      let similarityScore = 25;
      if (activeIndustry && d.industry.toLowerCase() === activeIndustry) {
        similarityScore += 35;
        matchedDimensions.push(`Industry: ${d.industry}`);
      }
      const overlapTags = d.tags.filter((t) => activeTags.has(t.toLowerCase()));
      if (overlapTags.length > 0) {
        similarityScore += Math.min(35, overlapTags.length * 15);
        matchedDimensions.push(`Tags: ${overlapTags.join(', ')}`);
      }
      if (activeDecision && d.riskTolerance === activeDecision.riskTolerance) {
        similarityScore += 10;
        matchedDimensions.push(`Risk Profile: ${d.riskTolerance}`);
      }

      const cal = summarizeCalibration(decMetrics);
      const recurringRootCauses = Array.from(
        new Set(
          decMetrics
            .map((m) => m.rootCauseCategory)
            .filter((c): c is RootCauseCategory => Boolean(c))
        )
      );
      const keyLessons = decMetrics
        .map((m) => m.lessonLearned?.trim())
        .filter((l): l is string => Boolean(l))
        .slice(0, 3);

      return {
        decisionId: d.id,
        decisionCode: d.code,
        decisionTitle: d.title,
        industry: d.industry,
        status: d.status,
        similarityScore: Math.min(100, similarityScore),
        matchedDimensions: matchedDimensions.length > 0 ? matchedDimensions : ['Cross-portfolio empirical telemetry'],
        dominantBias: cal.dominantBias,
        keyLessons,
        recurringRootCauses,
      };
    })
    .filter((item): item is InstitutionalLesson => item !== null)
    .sort((a, b) => b.similarityScore - a.similarityScore);
}

export function computeWhatChangedAlerts(params: {
  decisionId: string;
  evidence: EvidenceItem[];
  contradictions: EvidenceContradiction[];
  realityMetrics: RealityMetricTracking[];
  simulationRuns: SavedSimulationRun[];
  dependencyAlerts: DependencyImpactAlert[];
  freshnessThresholdDays?: number;
  categoryFreshnessPolicies?: Partial<Record<EvidenceItem['sourceType'], number>>;
}): WhatChangedAlert[] {
  const alerts: WhatChangedAlert[] = [];
  const threshold = params.freshnessThresholdDays ?? 180;

  const decisionEvidence = params.evidence.filter((e) => e.associatedDecisionId === params.decisionId);
  const staleItems = decisionEvidence.filter((e) => {
    const policy = resolveFreshnessPolicyDays(
      e.sourceType,
      e.freshnessPolicyDays,
      threshold,
      params.categoryFreshnessPolicies
    );
    return evaluateFreshness(e.publicationDate, policy, new Date(), e.reviewByDate).isStale;
  });

  if (staleItems.length > 0) {
    alerts.push({
      id: 'wc-stale-evidence',
      severity: 'warning',
      category: 'evidence',
      title: `${staleItems.length} stale intelligence record(s) exceed freshness policy`,
      detail: `Stale records include: ${staleItems.slice(0, 2).map((s) => s.title).join('; ')}.`,
      impactedArea: 'Research Library & Epistemic Confidence',
      recommendedAction: 'Refresh source documentation or re-verify assumptions before board sign-off.',
      affectedAssumptions: staleItems.slice(0, 3).map((s) => s.title),
      financialImplication: 'Outdated unit-cost or market-growth baselines may overstate Base Case NPV.',
      reSimulationRecommended: staleItems.length >= 2,
      humanReviewRequired: true,
    });
  }

  const depGraph = analyzeEvidenceDependencies(decisionEvidence);
  if (depGraph.concentrations.length > 0) {
    alerts.push({
      id: 'wc-assumption-concentration',
      severity: depGraph.concentrations.some((c) => c.riskLevel === 'critical') ? 'critical' : 'warning',
      category: 'evidence',
      title: `${depGraph.concentrations.length} unverified assumption concentration risk(s)`,
      detail: `${depGraph.concentrations[0].dependentCount} claims depend directly on "${depGraph.concentrations[0].assumptionTitle}" (${depGraph.concentrations[0].verificationStatus}).`,
      impactedArea: 'Research Library & Evidence Dependency Chain',
      recommendedAction: 'Verify the bottleneck assumption independently before relying on downstream claims.',
      affectedAssumptions: depGraph.concentrations.map((c) => c.assumptionTitle),
      financialImplication: 'Failure of a single unverified root assumption invalidates cascading revenue or timeline projections.',
      reSimulationRecommended: false,
      humanReviewRequired: true,
    });
  }

  const openContradictions = params.contradictions.filter(
    (c) => c.decisionId === params.decisionId && c.resolutionStatus === 'unresolved'
  );
  if (openContradictions.length > 0) {
    alerts.push({
      id: 'wc-contradictions',
      severity: 'critical',
      category: 'evidence',
      title: `${openContradictions.length} unresolved evidentiary contradiction(s)`,
      detail: openContradictions[0].description,
      impactedArea: 'Agent Council Consensus & Audit Readiness',
      recommendedAction: 'Resolve or qualify conflicting claims inside the Research Library.',
      affectedAssumptions: openContradictions.slice(0, 3).map((c) => c.metricOrTopic),
      financialImplication: 'Conflicting evidence creates unbounded P10/P90 variance across model assumptions.',
      reSimulationRecommended: true,
      humanReviewRequired: true,
    });
  }

  const highVariance = params.realityMetrics.filter(
    (m) => m.decisionId === params.decisionId && m.variancePct !== null && Math.abs(m.variancePct) >= 20
  );
  if (highVariance.length > 0) {
    alerts.push({
      id: 'wc-reality-drift',
      severity: 'warning',
      category: 'reality',
      title: `Reality Monitor flagged ${highVariance.length} material forecast drift observation(s)`,
      detail: `${highVariance[0].metricName} deviated by ${highVariance[0].variancePct}% vs baseline prediction.`,
      impactedArea: 'Reality Monitor & Monte Carlo Calibration',
      recommendedAction: 'Re-run Simulation Chamber with updated empirical parameters.',
      affectedAssumptions: highVariance.map((h) => `${h.metricName} (${h.variancePct}% drift)`),
      financialImplication: 'Empirical execution trajectory diverges materially from modeled cashflow curves.',
      reSimulationRecommended: true,
      humanReviewRequired: true,
    });
  }

  const latestSim = params.simulationRuns.find((s) => s.decisionId === params.decisionId);
  if (latestSim && latestSim.output.probabilityOfProfitability < 60) {
    alerts.push({
      id: 'wc-sim-fragility',
      severity: 'critical',
      category: 'simulation',
      title: 'Downside probability exceeds comfort threshold',
      detail: `Latest ${latestSim.scenarioName} run shows only ${latestSim.output.probabilityOfProfitability}% probability of positive NPV.`,
      impactedArea: 'Capital Allocation & Risk Governance',
      recommendedAction: 'Stage capital release into gated tranches or review Skeptic downside mitigations.',
      affectedAssumptions: ['Capital payback & growth elasticity thresholds'],
      financialImplication: `P10 downside NPV sits at $${(latestSim.output.p10NPV / 1_000_000).toFixed(2)}M.`,
      reSimulationRecommended: true,
      humanReviewRequired: true,
    });
  }

  const severeDep = params.dependencyAlerts.find((a) => a.level === 'critical');
  if (severeDep) {
    alerts.push({
      id: 'wc-dep-cascade',
      severity: 'critical',
      category: 'dependency',
      title: `Dependency shock invalidated ${severeDep.invalidatedAssumptions.length} assumption(s)`,
      detail: severeDep.impactSummary,
      impactedArea: 'Dependency Engine & Execution Runway',
      recommendedAction: 'Export shocked dependency profile to Simulation Chamber and re-evaluate.',
      affectedAssumptions: severeDep.invalidatedAssumptions,
      financialImplication: `Cascade threatens ${severeDep.affectedDownstreamCount} coupled financial/runway drivers.`,
      reSimulationRecommended: true,
      humanReviewRequired: true,
    });
  }

  return alerts;
}
