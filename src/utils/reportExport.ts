/**
 * KAIROS v1.0 // Executive Report & Audit Export Utilities
 * Generates downloadable PDF (jsPDF), JSON, and CSV packages from real state
 */

import { jsPDF } from 'jspdf';
import type {
  ApprovalRecord,
  AuditEventRecord,
  CouncilRun,
  Decision,
  DecisionVersionRecord,
  DependencyImpactAlert,
  EvidenceContradiction,
  EvidenceItem,
  ExecutionTask,
  InstitutionalLesson,
  RealityMetricTracking,
  SavedSimulationRun,
  ScorecardResult,
} from '../types/kairos';

export interface ExecutiveReportBundle {
  decision: Decision;
  scorecard?: ScorecardResult | null;
  evidence: EvidenceItem[];
  contradictions?: EvidenceContradiction[];
  councilRun?: CouncilRun | null;
  simulationRuns: SavedSimulationRun[];
  dependencyAlerts?: DependencyImpactAlert[];
  approvals: ApprovalRecord[];
  tasks: ExecutionTask[];
  realityMetrics: RealityMetricTracking[];
  institutionalLessons?: InstitutionalLesson[];
  versions?: DecisionVersionRecord[];
  auditEvents?: AuditEventRecord[];
}

export function downloadTextFile(filename: string, content: string, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDecisionJson(bundle: ExecutiveReportBundle) {
  const payload = {
    exportedAt: new Date().toISOString(),
    schema: 'KAIROS-DECISION-PACKAGE-v1.1',
    ratificationStatus:
      bundle.decision.status === 'approved' ||
      bundle.decision.status === 'in_execution' ||
      bundle.decision.status === 'monitored'
        ? 'RATIFIED'
        : 'PENDING_HUMAN_RATIFICATION',
    demoSandboxWatermark: Boolean(bundle.decision.isDemo),
    ...bundle,
  };
  downloadTextFile(
    `${bundle.decision.code}_Executive_Package_v${bundle.decision.version}.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportDecisionCsv(bundle: ExecutiveReportBundle) {
  const rows: string[][] = [
    ['Section', 'Code/ID', 'Title/Metric', 'Classification/Status', 'Value/Score', 'Detail'],
    [
      'Decision',
      bundle.decision.code,
      bundle.decision.title,
      bundle.decision.status,
      `$${(bundle.decision.capitalAllocation / 1_000_000).toFixed(2)}M`,
      bundle.decision.problemStatement,
    ],
  ];

  if (bundle.scorecard) {
    rows.push([
      'Scorecard',
      bundle.decision.code,
      bundle.scorecard.readinessBand,
      'readiness',
      `${bundle.scorecard.overallScore}/100`,
      bundle.scorecard.topGaps.join(' | '),
    ]);
  }

  for (const ev of bundle.evidence) {
    rows.push([
      'Evidence',
      ev.id,
      ev.title,
      `${ev.epistemicType} (${ev.verificationStatus})`,
      `${ev.confidenceScore}%`,
      `${ev.sourceDocument}: ${ev.extractedClaim}`,
    ]);
  }

  for (const sim of bundle.simulationRuns) {
    rows.push([
      'Simulation',
      sim.id,
      sim.scenarioName,
      `seed=${sim.seed} iter=${sim.iterations}`,
      `NPV $${(sim.output.expectedNPV / 1_000_000).toFixed(2)}M | P=${sim.output.probabilityOfProfitability}%`,
      `IRR=${sim.output.expectedIRR}% BreakEven=M${sim.output.breakEvenMonth}`,
    ]);
  }

  for (const t of bundle.tasks) {
    rows.push([
      'ExecutionTask',
      t.id,
      t.title,
      `${t.stage} (${t.priority})`,
      `$${t.budgetAllocated}`,
      `Owner=${t.owner} Deadline=${t.deadline} Progress=${t.progressPercentage}%`,
    ]);
  }

  for (const rm of bundle.realityMetrics) {
    rows.push([
      'RealityMonitor',
      rm.id,
      rm.metricName,
      rm.status,
      rm.variancePct === null ? 'N/A' : `${rm.variancePct}%`,
      `Pred=${rm.predictedValue} Actual=${rm.actualValue} ${rm.unit} | ${rm.rootCauseAnalysis}`,
    ]);
  }

  const csv = rows.map((r) => r.map(escapeCsv).join(',')).join('\n');
  downloadTextFile(
    `${bundle.decision.code}_Audit_Matrix_v${bundle.decision.version}.csv`,
    csv,
    'text/csv;charset=utf-8'
  );
}

export function exportDecisionPdf(bundle: ExecutiveReportBundle) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const isRatified = ['approved', 'in_execution', 'monitored'].includes(bundle.decision.status);

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  const addHeading = (title: string) => {
    ensureSpace(36);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(140, 108, 60);
    doc.text(title.toUpperCase(), margin, y);
    y += 5;
    doc.setDrawColor(192, 164, 119);
    doc.line(margin, y, pageWidth - margin, y);
    y += 13;
    doc.setTextColor(28, 30, 34);
  };

  const addParagraph = (text: string, fontSize = 9.2, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(15);
      doc.text(line, margin, y);
      y += fontSize + 3.5;
    }
  };

  // Header Banner
  doc.setFillColor(17, 19, 21);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(192, 164, 119);
  doc.text('KAIROS // EXECUTIVE DECISION INTELLIGENCE REPORT', margin, 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(231, 226, 217);
  doc.text(
    `${bundle.decision.code}  |  v${bundle.decision.version}.0  |  Stage: ${bundle.decision.status.toUpperCase()}  |  ${new Date().toISOString().slice(0, 19)} UTC`,
    margin,
    46
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(isRatified ? 130 : 220, isRatified ? 195 : 165, isRatified ? 160 : 95);
  const statusBanner = `${
    isRatified ? 'GOVERNANCE: RATIFIED DECISION' : 'ADVISORY PACKAGE — PENDING HUMAN RATIFICATION'
  }${bundle.decision.isDemo ? '   |   DEMO SANDBOX ILLUSTRATIVE DATA' : ''}`;
  doc.text(statusBanner, margin, 64);

  y = 102;
  doc.setTextColor(28, 30, 34);
  addParagraph(bundle.decision.title, 13, true);
  addParagraph(
    `Organization: ${bundle.decision.organization}  |  Industry: ${bundle.decision.industry}  |  Scope: ${bundle.decision.geographicScope}  |  Owner: ${bundle.decision.decisionOwner}`,
    8.8
  );
  addParagraph(
    `Capital Allocation: $${(bundle.decision.capitalAllocation / 1_000_000).toFixed(2)}M USD  |  Budget: $${(bundle.decision.budget / 1_000_000).toFixed(2)}M  |  Horizon: ${bundle.decision.timeHorizonMonths} Months  |  Risk Tolerance: ${bundle.decision.riskTolerance}`,
    8.8,
    true
  );

  // 1 & 2. Executive Brief, Objectives & Constraints
  addHeading('1. Executive Brief, Objectives & Constraints');
  addParagraph(bundle.decision.problemStatement || 'No problem statement logged.');
  if (bundle.decision.strategicObjective) {
    addParagraph(`Strategic Objective: ${bundle.decision.strategicObjective}`, 9.2, true);
  }
  if (bundle.decision.constraints.length > 0) {
    addParagraph(
      `Constraints (${bundle.decision.constraints.length}): ${bundle.decision.constraints
        .map((c) => `[${c.isHardConstraint ? 'HARD' : 'SOFT'} ${c.type}] ${c.description}`)
        .join('; ')}`,
      8.6
    );
  }
  if (bundle.decision.objectives.length > 0) {
    addParagraph(
      `Objectives: ${bundle.decision.objectives
        .map((o) => `[${o.priority.toUpperCase()}] ${o.metric}: ${o.targetValue}`)
        .join('; ')}`,
      8.6
    );
  }

  // 3. Scorecard
  if (bundle.scorecard) {
    addHeading('2. 7-Dimension Readiness Scorecard');
    addParagraph(
      `Overall Readiness: ${bundle.scorecard.overallScore}/100 (${bundle.scorecard.readinessBand})`,
      9.6,
      true
    );
    for (const dim of bundle.scorecard.dimensions) {
      addParagraph(
        `• ${dim.label}: ${dim.score}/100 — ${dim.rationale}${dim.requiresHumanReview ? ' [Human review flagged]' : ''}`,
        8.6
      );
    }
    if (bundle.scorecard.topGaps.length > 0) {
      addParagraph(`Top Readiness Gaps: ${bundle.scorecard.topGaps.join('; ')}`, 8.6, true);
    }
  }

  // 4 & 5. Evidence Ledger & Contradictions
  const openContradictions = (bundle.contradictions || []).filter((c) => c.resolutionStatus === 'unresolved');
  addHeading(`3. Evidence Provenance (${bundle.evidence.length} Claims) & Contradictions (${openContradictions.length} Unresolved)`);
  if (bundle.evidence.length === 0) {
    addParagraph('No evidence claims linked yet.');
  } else {
    for (const ev of bundle.evidence.slice(0, 14)) {
      addParagraph(
        `[${ev.epistemicType} | ${ev.verificationStatus.toUpperCase()} | ${ev.confidenceScore}%] ${ev.title} — "${ev.extractedClaim}" (Source: ${ev.sourceDocument}${ev.pageReference ? `, ${ev.pageReference}` : ''})`,
        8.5
      );
    }
  }
  for (const contr of openContradictions.slice(0, 5)) {
    addParagraph(
      `UNRESOLVED CONTRADICTION [${contr.severity.toUpperCase()}]: ${contr.description}`,
      8.5,
      true
    );
  }

  // 6 & 7. 7-Agent Council, Disagreements & Alternatives
  addHeading('4. 7-Agent Council Synthesis, Disagreements & Strategic Alternatives');
  if (bundle.councilRun && bundle.councilRun.status !== 'idle') {
    const isFallback =
      bundle.councilRun.sourceMode === 'deterministic_fallback' ||
      bundle.councilRun.sourceMode === 'partial_fallback';
    addParagraph(
      `Advisory Verdict: ${bundle.councilRun.verdict || 'N/A'}  |  Consensus: ${bundle.councilRun.consensusScore}%  |  Model: ${bundle.councilRun.modelUsed} (${bundle.councilRun.sourceMode || 'unknown'})`,
      9.2,
      true
    );
    if (isFallback) {
      addParagraph(
        'NOTICE: This council deliberation utilized deterministic fallback synthesis rather than live Gemini inference; treat findings as provisional pending live review.',
        8.5,
        true
      );
    }
    addParagraph(bundle.councilRun.synthesizedRecommendation, 8.8);
    if (bundle.councilRun.disagreements && bundle.councilRun.disagreements.length > 0) {
      for (const dis of bundle.councilRun.disagreements) {
        addParagraph(
          `Council Divergence [${dis.severity.toUpperCase()}] ${dis.topic}: ${dis.agentA} ("${dis.positionA}") vs ${dis.agentB} ("${dis.positionB}"). Resolution: ${dis.arbiterResolution}`,
          8.4
        );
      }
    }
    if (bundle.councilRun.alternatives.length > 0) {
      for (const alt of bundle.councilRun.alternatives) {
        addParagraph(
          `Alternative [${alt.status.toUpperCase()}] ${alt.title} — Score ${alt.score}/100 | EV $${(alt.expectedValue / 1_000_000).toFixed(2)}M | Risk ${alt.riskScore}/100${alt.rejectionReason ? ` | Rejection note: ${alt.rejectionReason}` : ''}`,
          8.4
        );
      }
    }
  } else {
    addParagraph('Council deliberation has not been executed for this decision yet.');
  }

  // 8 & 9. Quantitative Simulation & Dependency Sensitivity
  addHeading(`5. Quantitative Simulation (${bundle.simulationRuns.length} Runs) & Dependency Sensitivity`);
  if (bundle.simulationRuns.length === 0) {
    addParagraph('No saved Monte Carlo simulation runs linked to this decision.');
  } else {
    for (const sim of bundle.simulationRuns.slice(0, 5)) {
      addParagraph(
        `[${sim.scenarioName} | ${sim.iterations} runs | seed=${sim.seed}] Expected NPV: $${(sim.output.expectedNPV / 1_000_000).toFixed(2)}M | P10: $${(sim.output.p10NPV / 1_000_000).toFixed(2)}M | P50: $${(sim.output.p50NPV / 1_000_000).toFixed(2)}M | P90: $${(sim.output.p90NPV / 1_000_000).toFixed(2)}M | IRR: ${sim.output.expectedIRR}% | Break-Even: M${sim.output.breakEvenMonth} | Profitability Odds: ${sim.output.probabilityOfProfitability}%`,
        8.5
      );
    }
    const latest = bundle.simulationRuns[0].output;
    if (latest.scenarioComparison && latest.scenarioComparison.length > 0) {
      addParagraph(
        `Scenario Matrix: ${latest.scenarioComparison
          .map((s) => `${s.scenarioName}: NPV $${(s.expectedNPV / 1_000_000).toFixed(2)}M (${s.probabilityOfProfitability}% win)`)
          .join(' | ')}`,
        8.3
      );
    }
    if (latest.modelCaveats && latest.modelCaveats.length > 0) {
      addParagraph(`Modeling Caveat: ${latest.modelCaveats[0]}`, 8.2);
    }
  }
  if (bundle.dependencyAlerts && bundle.dependencyAlerts.length > 0) {
    for (const da of bundle.dependencyAlerts.slice(0, 3)) {
      addParagraph(
        `Dependency Cascade [${da.level.toUpperCase()}]: ${da.impactSummary}`,
        8.4
      );
    }
  }

  // 10 & 11. Governance Approvals & Execution Milestones
  addHeading(`6. Governance Ratification (${bundle.approvals.length}) & Execution Milestones (${bundle.tasks.length})`);
  if (bundle.approvals.length === 0) {
    addParagraph('No board approval records signed yet. Decision remains advisory pending human quorum.');
  } else {
    for (const appr of bundle.approvals) {
      addParagraph(
        `Approval [${appr.status.toUpperCase()}] v${appr.decisionVersion ?? bundle.decision.version} by ${appr.approverName} (${appr.approverTitle}) — Seal: ${appr.digitalSignature}`,
        8.6,
        true
      );
      addParagraph(`Memo: ${appr.executiveMemo}`, 8.5);
    }
  }
  const overdueCount = bundle.tasks.filter((t) => t.isOverdue && t.stage !== 'completed').length;
  addParagraph(
    `Execution Tracker: ${bundle.tasks.length} milestone(s), ${bundle.tasks.filter((t) => t.stage === 'completed').length} completed, ${overdueCount} overdue.`,
    8.6
  );
  for (const t of bundle.tasks.slice(0, 8)) {
    addParagraph(
      `• [${t.stage.toUpperCase()} ${t.progressPercentage}%] ${t.title} — Owner: ${t.owner} | Due: ${t.deadline}${t.blockers.length > 0 ? ` | BLOCKERS: ${t.blockers.join(', ')}` : ''}`,
      8.3
    );
  }

  // 12 & 13. Reality Calibration & Institutional Lessons
  addHeading(`7. Reality Calibration (${bundle.realityMetrics.length}) & Institutional Lessons`);
  if (bundle.realityMetrics.length === 0) {
    addParagraph('No post-decision field observations recorded yet.');
  } else {
    for (const rm of bundle.realityMetrics.slice(0, 8)) {
      const varianceStr = rm.variancePct === null ? 'N/A' : `${rm.variancePct > 0 ? '+' : ''}${rm.variancePct}%`;
      addParagraph(
        `Reality [${rm.status.toUpperCase()}] ${rm.metricName}: Predicted ${rm.predictedValue} vs Actual ${rm.actualValue} ${rm.unit} (${varianceStr}) — ${rm.lessonLearned}`,
        8.4
      );
    }
  }
  if (bundle.institutionalLessons && bundle.institutionalLessons.length > 0) {
    for (const lesson of bundle.institutionalLessons.slice(0, 3)) {
      addParagraph(
        `Historical Lesson (${lesson.decisionCode} • ${lesson.similarityScore}% match, ${lesson.dominantBias} bias): ${lesson.keyLessons[0] || 'Logged observation'}`,
        8.3
      );
    }
  }

  // 14 & 15. Version Lineage & Tamper-Evident Audit Excerpt
  if (bundle.versions && bundle.versions.length > 0) {
    addHeading(`8. Version Lineage (${bundle.versions.length} Revisions)`);
    for (const v of bundle.versions.slice(0, 6)) {
      addParagraph(
        `v${v.version}.0 (${v.createdAt.slice(0, 10)}) by ${v.authorEmail}: ${v.changeSummary}`,
        8.3
      );
    }
  }

  if (bundle.auditEvents && bundle.auditEvents.length > 0) {
    addHeading('9. Tamper-Evident Audit Chain Excerpt');
    for (const evt of bundle.auditEvents.slice(0, 10)) {
      addParagraph(
        `[${evt.createdAt.slice(0, 19)}] ${evt.action} (${evt.entityType}:${evt.entityId}) by ${evt.userEmail} | hash=${evt.eventHash.slice(0, 16)}...`,
        8.1
      );
    }
  }

  doc.save(`${bundle.decision.code}_Board_Executive_Report_v${bundle.decision.version}.pdf`);
}
