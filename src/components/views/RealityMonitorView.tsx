/**
 * KAIROS v1.0 // Reality Monitor & Forecast Calibration Engine
 * Zero-denominator-safe variance rendering, forecast bias classification, root-cause taxonomy, and empirical calibration metrics
 */

import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, Plus, Compass, BookMarked } from 'lucide-react';
import type {
  Decision,
  InstitutionalLesson,
  RealityMetricTracking,
  RootCauseCategory,
} from '../../types/kairos';
import { summarizeCalibration } from '../../utils/epistemic';

interface RealityMonitorViewProps {
  decision: Decision | null;
  realityMetrics: RealityMetricTracking[];
  institutionalLessons?: InstitutionalLesson[];
  onAddRealityObservation: (obs: Partial<RealityMetricTracking>) => Promise<void>;
}

export const RealityMonitorView: React.FC<RealityMonitorViewProps> = ({
  decision,
  realityMetrics,
  institutionalLessons = [],
  onAddRealityObservation,
}) => {
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [metricName, setMetricName] = useState<string>('');
  const [category, setCategory] = useState<RealityMetricTracking['category']>('revenue');
  const [predictedVal, setPredictedVal] = useState<number>(100000);
  const [actualVal, setActualVal] = useState<number>(115000);
  const [unit, setUnit] = useState<string>('USD/mo');
  const [reportingPeriod, setReportingPeriod] = useState<string>('2026-Q4');
  const [source, setSource] = useState<string>('ERP Telemetry');
  const [verificationStatus, setVerificationStatus] =
    useState<NonNullable<RealityMetricTracking['verificationStatus']>>('verified');
  const [rootCauseCategory, setRootCauseCategory] = useState<RootCauseCategory>('market_conditions');
  const [rootCause, setRootCause] = useState<string>('');
  const [lessonLearned, setLessonLearned] = useState<string>('');

  const scopedMetrics = useMemo(
    () =>
      decision ? realityMetrics.filter((r) => !r.decisionId || r.decisionId === decision.id) : realityMetrics,
    [decision, realityMetrics]
  );

  const sortedChronological = useMemo(
    () =>
      [...scopedMetrics].sort(
        (a, b) => new Date(a.observationDate).getTime() - new Date(b.observationDate).getTime()
      ),
    [scopedMetrics]
  );

  const calibration = summarizeCalibration(scopedMetrics);

  const handleCreateObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metricName.trim()) return;

    await onAddRealityObservation({
      decisionId: decision?.id || '',
      metricName: metricName.trim(),
      category,
      predictedValue: predictedVal,
      actualValue: actualVal,
      unit,
      reportingPeriod: reportingPeriod.trim() || undefined,
      source: source.trim() || undefined,
      verificationStatus,
      rootCauseCategory,
      rootCauseAnalysis: rootCause.trim() || 'Observed operational outcome recorded.',
      lessonLearned: lessonLearned.trim() || 'Model parameters calibrated against empirical variance.',
    });

    setMetricName('');
    setRootCause('');
    setLessonLearned('');
    setIsAdding(false);
  };

  const trendBadgeColor =
    calibration.trendDirection === 'improving'
      ? 'text-[#667f72] bg-[#667f72]/15 border-[#667f72]/30'
      : calibration.trendDirection === 'diverging'
      ? 'text-[#c85a5a] bg-[#c85a5a]/15 border-[#c85a5a]/30'
      : 'text-[#c0a477] bg-[#c0a477]/15 border-[#c0a477]/30';

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              REALITY MONITOR // CALIBRATION ENGINE
            </span>
            <span className="mono text-xs text-[#777e80]">DECISION: {decision?.code || 'ALL'}</span>
            {calibration.trendDirection && (
              <span className={`mono text-[10px] px-2 py-0.5 rounded border uppercase ${trendBadgeColor}`}>
                TREND: {calibration.trendDirection.replace('_', ' ')}
              </span>
            )}
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Prediction vs Reality Variance & Forecast Bias Calibration
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Compare original quantitative forecasts against field actuals with zero-denominator safety, chronological forecast accuracy tracking, bias classification, and institutional memory.
          </p>
        </div>

        <button
          onClick={() => setIsAdding(true)}
          className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs tracking-wider transition-colors flex items-center space-x-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Record Observation</span>
        </button>
      </div>

      {/* Calibration Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Mean Assumption Accuracy</div>
          <div className="text-2xl font-bold mono text-[#667f72] mt-1">{calibration.meanAccuracyScore}%</div>
          <div className="text-[10px] text-[#777e80] mt-0.5">{calibration.totalObservations} observations</div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Mean Absolute Error</div>
          <div className="text-2xl font-bold mono text-[#c0a477] mt-1">
            {calibration.meanAbsoluteError.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#777e80] mt-0.5">Forecast vs field delta</div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono uppercase text-[#777e80]">Dominant Forecast Bias</div>
          <div className="text-2xl font-bold mono text-[#e7e2d9] mt-1 uppercase">{calibration.dominantBias}</div>
          <div className="text-[10px] text-[#777e80] mt-0.5">
            Opt {calibration.optimisticCount} • Cons {calibration.conservativeCount} • Cal {calibration.calibratedCount}
          </div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#c0a477]/30">
          <div className="text-[10px] mono uppercase text-[#c0a477] flex items-center space-x-1">
            <Compass className="w-3 h-3" />
            <span>Calibration Guidance</span>
          </div>
          <div className="text-xs text-[#e7e2d9] mt-1.5 leading-snug">{calibration.calibrationRecommendation}</div>
        </div>
      </div>

      {/* Add Observation Form */}
      {isAdding && (
        <form onSubmit={handleCreateObservation} className="p-5 rounded bg-[#202326] border border-[#c0a477]/40 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
            <span className="text-xs font-mono uppercase text-[#c0a477]">RECORD POST-DECISION OBSERVATION</span>
            <button type="button" onClick={() => setIsAdding(false)} className="text-xs text-[#777e80]">
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              type="text"
              required
              value={metricName}
              onChange={(e) => setMetricName(e.target.value)}
              placeholder="Metric Name (e.g. Month-6 CAC)"
              className="sm:col-span-2 bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as RealityMetricTracking['category'])}
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            >
              <option value="revenue">Revenue</option>
              <option value="unit_economics">Unit Economics</option>
              <option value="adoption">Adoption</option>
              <option value="efficiency">Efficiency</option>
              <option value="timeline">Timeline</option>
            </select>
            <input
              type="number"
              value={predictedVal}
              onChange={(e) => setPredictedVal(Number(e.target.value))}
              placeholder="Predicted"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs mono text-[#e7e2d9]"
            />
            <input
              type="number"
              value={actualVal}
              onChange={(e) => setActualVal(Number(e.target.value))}
              placeholder="Actual"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs mono text-[#c0a477]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Unit (USD/mo, %)"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <input
              type="text"
              value={reportingPeriod}
              onChange={(e) => setReportingPeriod(e.target.value)}
              placeholder="Reporting Period (e.g. 2026-Q4)"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Telemetry Source (e.g. ERP)"
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <select
              value={verificationStatus}
              onChange={(e) =>
                setVerificationStatus(e.target.value as NonNullable<RealityMetricTracking['verificationStatus']>)
              }
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            >
              <option value="verified">Verified Telemetry</option>
              <option value="provisional">Provisional Estimate</option>
              <option value="disputed">Disputed Reading</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={rootCauseCategory}
              onChange={(e) => setRootCauseCategory(e.target.value as RootCauseCategory)}
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            >
              <option value="market_conditions">Market Conditions</option>
              <option value="competitor_response">Competitor Response</option>
              <option value="execution_delay">Execution Delay</option>
              <option value="pricing_pressure">Pricing Pressure</option>
              <option value="regulatory_friction">Regulatory Friction</option>
              <option value="model_misspecification">Model Misspecification</option>
            </select>
            <input
              type="text"
              value={rootCause}
              onChange={(e) => setRootCause(e.target.value)}
              placeholder="Root Cause Analysis..."
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
            <input
              type="text"
              value={lessonLearned}
              onChange={(e) => setLessonLearned(e.target.value)}
              placeholder="Institutional Lesson Learned..."
              className="bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-1.5 text-xs text-[#e7e2d9]"
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-4 py-1.5 rounded bg-[#c0a477] text-[#111315] text-xs font-semibold">
              Commit Observation
            </button>
          </div>
        </form>
      )}

      {/* Chronological Forecast Accuracy Trend Chart */}
      <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
        <div className="flex items-center justify-between">
          <span className="mono text-xs uppercase text-[#e7e2d9] font-semibold">
            CHRONOLOGICAL FORECAST ACCURACY TRAJECTORY
          </span>
          <span className="mono text-[10px] text-[#777e80]">
            {sortedChronological.length} RECORDED POINT(S)
          </span>
        </div>

        {sortedChronological.length < 2 ? (
          <div className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/10 text-xs text-[#777e80]">
            At least 2 chronological reality observations are required to chart forecast accuracy trajectory (minimum 3 points for directional trend classification).
          </div>
        ) : (
          <div className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/10">
            <svg viewBox="0 0 640 160" className="w-full h-40">
              {[25, 50, 75, 100].map((yVal) => {
                const yPos = 130 - (yVal / 100) * 105;
                return (
                  <g key={yVal}>
                    <line x1="36" y1={yPos} x2="620" y2={yPos} stroke="#e7e2d9" strokeOpacity="0.08" strokeDasharray="3 3" />
                    <text x="8" y={yPos + 3} fill="#777e80" fontSize="9" fontFamily="IBM Plex Mono">
                      {yVal}%
                    </text>
                  </g>
                );
              })}
              {(() => {
                const pts = sortedChronological.map((item, idx) => {
                  const x =
                    sortedChronological.length === 1
                      ? 320
                      : 55 + (idx / (sortedChronological.length - 1)) * 540;
                  const y = 130 - (Math.min(100, Math.max(0, item.assumptionAccuracyRating)) / 100) * 105;
                  return { x, y, item };
                });
                const polylinePoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
                return (
                  <>
                    <polyline
                      fill="none"
                      stroke="#c0a477"
                      strokeWidth="2"
                      points={polylinePoints}
                    />
                    {pts.map((p) => (
                      <g key={p.item.id}>
                        <circle cx={p.x} cy={p.y} r="4" fill="#111315" stroke="#c0a477" strokeWidth="2" />
                        <text x={p.x} y={p.y - 8} textAnchor="middle" fill="#e7e2d9" fontSize="9" fontFamily="IBM Plex Mono">
                          {p.item.assumptionAccuracyRating}%
                        </text>
                        <text x={p.x} y="150" textAnchor="middle" fill="#777e80" fontSize="8.5" fontFamily="IBM Plex Mono">
                          {p.item.reportingPeriod || p.item.observationDate.slice(0, 10)}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        )}
      </div>

      {/* Observation Cards */}
      {scopedMetrics.length === 0 ? (
        <div className="p-8 rounded bg-[#202326] border border-[#e7e2d9]/10 text-center space-y-2">
          <Compass className="w-7 h-7 text-[#c0a477] mx-auto opacity-80" />
          <div className="text-sm font-semibold text-[#e7e2d9]">No Post-Decision Observations Recorded</div>
          <p className="text-xs text-[#777e80] max-w-lg mx-auto">
            Log actual revenue, unit economics, or delivery telemetry to track assumption variance and calibrate future Monte Carlo parameters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {scopedMetrics.map((item) => {
            const vPct = item.variancePct;
            const isPositive = vPct !== null && vPct > 0;
            return (
              <div key={item.id} className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mono text-[10px] uppercase text-[#777e80] bg-[#111315] px-1.5 py-0.5 rounded">
                        {item.category}
                      </span>
                      {item.forecastBias && (
                        <span className="mono text-[10px] uppercase text-[#c0a477] bg-[#111315] px-1.5 py-0.5 rounded">
                          BIAS: {item.forecastBias}
                        </span>
                      )}
                      {item.rootCauseCategory && (
                        <span className="mono text-[10px] uppercase text-[#777e80] bg-[#111315] px-1.5 py-0.5 rounded">
                          {item.rootCauseCategory.replace('_', ' ')}
                        </span>
                      )}
                      {item.reportingPeriod && (
                        <span className="mono text-[10px] uppercase text-[#e7e2d9] bg-[#111315] px-1.5 py-0.5 rounded">
                          {item.reportingPeriod}
                        </span>
                      )}
                      {item.verificationStatus && (
                        <span
                          className={`mono text-[10px] uppercase px-1.5 py-0.5 rounded ${
                            item.verificationStatus === 'verified'
                              ? 'bg-[#667f72]/15 text-[#667f72]'
                              : item.verificationStatus === 'disputed'
                              ? 'bg-[#c85a5a]/15 text-[#c85a5a]'
                              : 'bg-[#c0a477]/15 text-[#c0a477]'
                          }`}
                        >
                          {item.verificationStatus}
                        </span>
                      )}
                      <span className="mono text-[10px] text-[#777e80]">{item.observationDate}</span>
                      {item.source && <span className="mono text-[10px] text-[#777e80]">• {item.source}</span>}
                    </div>
                    <h3 className="text-sm font-bold text-[#e7e2d9] mt-1">{item.metricName}</h3>
                  </div>

                  <div className="flex items-center space-x-4">
                    <div className="text-right mono text-xs">
                      <div className="text-[#777e80]">
                        Pred: {item.predictedValue.toLocaleString()} {item.unit}
                      </div>
                      <div className="text-[#e7e2d9] font-bold">
                        Actual: {item.actualValue.toLocaleString()} {item.unit}
                      </div>
                    </div>

                    <div
                      className={`px-3 py-1.5 rounded font-mono text-xs font-bold flex items-center space-x-1.5 ${
                        item.status === 'outperforming'
                          ? 'bg-[#667f72]/20 text-[#667f72] border border-[#667f72]/30'
                          : item.status === 'underperforming'
                          ? 'bg-[#c85a5a]/20 text-[#c85a5a] border border-[#c85a5a]/30'
                          : 'bg-[#c0a477]/20 text-[#c0a477] border border-[#c0a477]/30'
                      }`}
                    >
                      {vPct !== null && (isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />)}
                      <span>{vPct === null ? 'N/A' : vPct > 0 ? `+${vPct}%` : `${vPct}%`}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#e7e2d9]/5 text-xs">
                  <div>
                    <span className="mono text-[10px] text-[#777e80] uppercase block">Root Cause</span>
                    <p className="text-[#e7e2d9] mt-0.5">{item.rootCauseAnalysis}</p>
                  </div>
                  <div>
                    <span className="mono text-[10px] text-[#c0a477] uppercase block">Lesson Learned</span>
                    <p className="text-[#e7e2d9] mt-0.5">{item.lessonLearned}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Institutional Lessons & Similar Historical Decisions */}
      <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
        <div className="flex items-center justify-between border-b border-[#e7e2d9]/10 pb-3">
          <div className="flex items-center space-x-2">
            <BookMarked className="w-4 h-4 text-[#c0a477]" />
            <span className="mono text-xs font-semibold uppercase text-[#e7e2d9]">
              INSTITUTIONAL MEMORY // SIMILAR HISTORICAL DECISIONS ({institutionalLessons.length})
            </span>
          </div>
          <span className="mono text-[10px] text-[#777e80]">Cross-decision empirical calibration</span>
        </div>

        {institutionalLessons.length === 0 ? (
          <div className="text-xs text-[#777e80] bg-[#111315] p-3 rounded">
            No comparable historical decisions with post-decision observations found in this workspace yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {institutionalLessons.map((lesson) => (
              <div key={lesson.decisionId} className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className="mono text-[11px] font-bold text-[#c0a477]">{lesson.decisionCode}</span>
                    <span className="font-semibold text-[#e7e2d9] truncate">{lesson.decisionTitle}</span>
                  </div>
                  <span className="mono text-[10px] px-2 py-0.5 rounded bg-[#667f72]/15 text-[#667f72] shrink-0">
                    {lesson.similarityScore}% MATCH
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] mono text-[#777e80]">
                  <span className="uppercase bg-[#202326] px-1.5 py-0.5 rounded">BIAS: {lesson.dominantBias}</span>
                  {lesson.matchedDimensions.map((dim) => (
                    <span key={dim} className="bg-[#202326] px-1.5 py-0.5 rounded text-[#c0a477]">
                      {dim}
                    </span>
                  ))}
                  {lesson.recurringRootCauses.map((rc) => (
                    <span key={rc} className="bg-[#202326] px-1.5 py-0.5 rounded uppercase">
                      {rc.replace('_', ' ')}
                    </span>
                  ))}
                </div>
                <ul className="space-y-1 text-[11px] text-[#e7e2d9]/90">
                  {lesson.keyLessons.map((txt, idx) => (
                    <li key={idx}>• {txt}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

