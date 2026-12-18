/**
 * KAIROS v1.0 // Quantitative Monte Carlo Simulation Chamber
 * Cholesky 3x3 Correlated Stochastic Engine, Custom Distributions, Convergence Diagnostics & Expanded Unit Economics
 */

import React, { useState, useEffect } from 'react';
import {
  Sliders,
  RotateCcw,
  Info,
  Save,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type {
  Decision,
  DistributionType,
  SavedSimulationRun,
  SimulationOutput,
  SimulationParameters,
} from '../../types/kairos';
import { INITIAL_SIM_PARAMS } from '../../data/seedData';
import {
  DEFAULT_DISCRETE_BUCKETS,
  deriveSimulationParamsForDecision,
  runScenarioAnalysis,
} from '../../utils/simulationEngine';

interface SimulationChamberViewProps {
  decision: Decision | null;
  initialParams?: SimulationParameters;
  savedRuns: SavedSimulationRun[];
  isAuthenticated: boolean;
  onSaveSimulation: (
    params: SimulationParameters,
    scenario: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test'
  ) => Promise<void>;
}

export const SimulationChamberView: React.FC<SimulationChamberViewProps> = ({
  decision,
  initialParams = INITIAL_SIM_PARAMS,
  savedRuns,
  isAuthenticated,
  onSaveSimulation,
}) => {
  const [params, setParams] = useState<SimulationParameters>({
    ...INITIAL_SIM_PARAMS,
    ...initialParams,
    iterations: initialParams.iterations ?? 1000,
    seed: initialParams.seed ?? 101,
    grossMarginPct: initialParams.grossMarginPct ?? 72,
    monthlyChurnPct: initialParams.monthlyChurnPct ?? 2.5,
    taxRatePct: initialParams.taxRatePct ?? 21,
    workingCapitalPct: initialParams.workingCapitalPct ?? 8,
    debtFinancing: initialParams.debtFinancing ?? 0,
    debtInterestRatePct: initialParams.debtInterestRatePct ?? 6.5,
    distributions: initialParams.distributions || {
      growth: 'normal',
      cac: 'lognormal',
      opex: 'triangular',
    },
    correlations: initialParams.correlations || {
      growthCac: 0.25,
      growthOpex: 0.35,
      cacOpex: 0.2,
    },
  });

  const [scenario, setScenario] = useState<'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test'>('Base Case');
  const [tornadoMode, setTornadoMode] = useState<'local' | 'global'>('local');
  const [output, setOutput] = useState<SimulationOutput>(() => runScenarioAnalysis(params, 'Base Case'));
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Sync cleanly when switching decisions or receiving bridged Dependency Engine values
  useEffect(() => {
    const derived = decision
      ? deriveSimulationParamsForDecision(decision, savedRuns, initialParams)
      : { ...INITIAL_SIM_PARAMS, ...initialParams };
    setParams(derived);
  }, [decision?.id, initialParams]);

  useEffect(() => {
    setOutput(runScenarioAnalysis(params, scenario));
  }, [params, scenario]);

  const handleParamChange = (key: keyof SimulationParameters, value: number) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const handleDistributionChange = (key: 'growth' | 'cac' | 'opex', dist: DistributionType) => {
    setParams((prev) => ({
      ...prev,
      distributions: {
        ...(prev.distributions || { growth: 'normal', cac: 'lognormal', opex: 'triangular' }),
        [key]: dist,
      },
    }));
  };

  const handleCorrelationChange = (key: 'growthCac' | 'growthOpex' | 'cacOpex', value: number) => {
    setParams((prev) => ({
      ...prev,
      correlations: {
        ...(prev.correlations || { growthCac: 0.25, growthOpex: 0.35, cacOpex: 0.2 }),
        [key]: value,
      },
    }));
  };

  const handleResetParams = () => {
    setParams({
      ...INITIAL_SIM_PARAMS,
      iterations: 1000,
      seed: 101,
      grossMarginPct: 72,
      monthlyChurnPct: 2.5,
      taxRatePct: 21,
      workingCapitalPct: 8,
      debtFinancing: 0,
      debtInterestRatePct: 6.5,
      distributions: { growth: 'normal', cac: 'lognormal', opex: 'triangular' },
      correlations: { growthCac: 0.25, growthOpex: 0.35, cacOpex: 0.2 },
    });
    setScenario('Base Case');
  };

  const handleSaveRun = async () => {
    setIsSaving(true);
    try {
      await onSaveSimulation(params, scenario);
    } finally {
      setIsSaving(false);
    }
  };

  const trajectory = output.monthlyTrajectory;
  const maxRevenue = Math.max(...trajectory.map((t) => t.revenue), 1000);
  const maxCosts = Math.max(...trajectory.map((t) => t.operatingCosts), 1000);
  const chartMaxY = Math.max(maxRevenue, maxCosts) * 1.15;
  const minCumCash = Math.min(...trajectory.map((t) => t.cumulativeCash), -params.capitalAllocation);
  const maxCumCash = Math.max(...trajectory.map((t) => t.cumulativeCash), 0);
  const cumSpan = Math.max(1, maxCumCash - minCumCash);

  const bins = output.distributionBins;
  const maxFreq = Math.max(...bins.map((b) => b.frequency), 1);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              SIMULATION CHAMBER // CHOLESKY MONTE CARLO
            </span>
            <span className="mono text-xs text-[#777e80]">
              {params.iterations || 1000} ITERATIONS • SEED #{params.seed || 101}
            </span>
            {output.convergence && (
              <span
                className={`mono text-[11px] px-2 py-0.5 rounded flex items-center space-x-1 ${
                  output.convergence.converged && output.convergence.correlationMatrixValid
                    ? 'bg-[#667f72]/15 text-[#667f72]'
                    : 'bg-[#c0a477]/15 text-[#c0a477]'
                }`}
              >
                {output.convergence.converged ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                <span>
                  {output.convergence.converged ? 'CONVERGED' : 'INCREASE ITERATIONS'} (Drift{' '}
                  {output.convergence.relativeDriftPct}%)
                </span>
              </span>
            )}
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Correlated Stochastic Modeling & Unit Economics
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Seeded Cholesky 3x3 correlated draws across Growth, CAC, and OpEx using Normal, Lognormal, Uniform, Triangular, or Empirical Discrete distributions with full Free Cash Flow modeling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(['Base Case', 'Bull Case', 'Bear Case', 'Stress Test'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScenario(s)}
              className={`px-3 py-1.5 rounded text-xs mono font-semibold transition-all ${
                scenario === s
                  ? 'bg-[#c0a477] text-[#111315]'
                  : 'bg-[#111315] text-[#777e80] hover:text-[#e7e2d9] border border-[#e7e2d9]/10'
              }`}
            >
              {s}
            </button>
          ))}
          {decision && (
            <button
              onClick={handleSaveRun}
              disabled={isSaving}
              title={
                isAuthenticated
                  ? `Save run to ${decision.code}`
                  : `Attach simulation baseline to ${decision.code} in current session`
              }
              className="px-3.5 py-1.5 rounded bg-[#667f72] hover:bg-[#7b9789] text-[#111315] font-semibold text-xs flex items-center space-x-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : isAuthenticated ? `Save to ${decision.code}` : `Attach to ${decision.code}`}</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Output KPI Scorecard */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono text-[#777e80] uppercase">Expected Net Present Value</div>
          <div className={`text-2xl font-bold mono mt-1 ${output.expectedNPV >= 0 ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
            {output.expectedNPV >= 0
              ? `+$${(output.expectedNPV / 1000000).toFixed(2)}M`
              : `-$${(Math.abs(output.expectedNPV) / 1000000).toFixed(2)}M`}
          </div>
          <div className="text-[10px] text-[#777e80] mt-0.5 mono">
            P10: ${(output.p10NPV / 1000000).toFixed(2)}M | P90: ${(output.p90NPV / 1000000).toFixed(2)}M
          </div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono text-[#777e80] uppercase">Expected IRR</div>
          <div className="text-2xl font-bold mono text-[#c0a477] mt-1">
            {output.expectedIRR > -90 ? `${output.expectedIRR}%` : 'Sub-zero'}
          </div>
          <div className="text-[10px] text-[#777e80] mt-0.5 mono">
            SE(NPV): ${((output.convergence?.standardErrorNPV || 0) / 1000).toFixed(1)}k
          </div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono text-[#777e80] uppercase">Break-Even Horizon</div>
          <div className="text-2xl font-bold mono text-[#e7e2d9] mt-1">
            {output.breakEvenMonth > 0 ? `Month ${output.breakEvenMonth}` : 'Beyond Horizon'}
          </div>
          <div className="text-[10px] text-[#667f72] mt-0.5 mono">
            CAC Payback: {output.paybackMonths ?? '—'} mo
          </div>
        </div>

        <div className="p-4 rounded bg-[#202326] border border-[#e7e2d9]/10">
          <div className="text-[10px] mono text-[#777e80] uppercase">Profitability Odds</div>
          <div className="text-2xl font-bold mono text-[#667f72] mt-1">{output.probabilityOfProfitability}%</div>
          <div className="text-[10px] text-[#777e80] mt-0.5 mono">
            LTV/CAC: {output.ltvCacRatio ?? '—'}x • Year-1 FCF: ${((output.fcfYear1 || 0) / 1000000).toFixed(2)}M
          </div>
        </div>
      </div>

      {/* Extended Unit Economics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs">
          <div className="mono text-[10px] text-[#777e80] uppercase">Customer LTV</div>
          <div className="mono text-sm font-bold text-[#e7e2d9]">${(output.ltv || 0).toLocaleString()}</div>
        </div>
        <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs">
          <div className="mono text-[10px] text-[#777e80] uppercase">LTV : CAC Ratio</div>
          <div className="mono text-sm font-bold text-[#c0a477]">{output.ltvCacRatio ?? '—'}x</div>
        </div>
        <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs">
          <div className="mono text-[10px] text-[#777e80] uppercase">Gross Margin</div>
          <div className="mono text-sm font-bold text-[#667f72]">{output.grossMarginPct ?? 72}%</div>
        </div>
        <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs">
          <div className="mono text-[10px] text-[#777e80] uppercase">CAC Payback</div>
          <div className="mono text-sm font-bold text-[#e7e2d9]">{output.paybackMonths ?? '—'} mo</div>
        </div>
        <div className="p-3 rounded bg-[#202326] border border-[#e7e2d9]/10 text-xs">
          <div className="mono text-[10px] text-[#777e80] uppercase">Year-1 Free Cash Flow</div>
          <div className={`mono text-sm font-bold ${(output.fcfYear1 || 0) >= 0 ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
            ${((output.fcfYear1 || 0) / 1000000).toFixed(2)}M
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Trajectory Chart */}
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  MONTHLY CASH-FLOW TRAJECTORY
                </h3>
                <p className="text-[11px] text-[#777e80]">
                  Green: Revenue | Red: Operating Costs | Gold: Cumulative Cash
                </p>
              </div>
            </div>

            <div className="h-60 w-full relative">
              <svg className="w-full h-full" viewBox="0 0 600 220" preserveAspectRatio="none">
                {[0.25, 0.5, 0.75, 1.0].map((frac, idx) => (
                  <line
                    key={idx}
                    x1="40"
                    y1={200 - frac * 180}
                    x2="590"
                    y2={200 - frac * 180}
                    stroke="#e7e2d9"
                    strokeOpacity="0.05"
                    strokeDasharray="2 2"
                  />
                ))}

                <polyline
                  fill="none"
                  stroke="#667f72"
                  strokeWidth="2.5"
                  points={trajectory
                    .map((t, idx) => {
                      const x = 50 + (idx / Math.max(1, trajectory.length - 1)) * 530;
                      const y = 200 - (t.revenue / chartMaxY) * 180;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />

                <polyline
                  fill="none"
                  stroke="#c85a5a"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                  points={trajectory
                    .map((t, idx) => {
                      const x = 50 + (idx / Math.max(1, trajectory.length - 1)) * 530;
                      const y = 200 - (t.operatingCosts / chartMaxY) * 180;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />

                <polyline
                  fill="none"
                  stroke="#c0a477"
                  strokeWidth="2.2"
                  points={trajectory
                    .map((t, idx) => {
                      const x = 50 + (idx / Math.max(1, trajectory.length - 1)) * 530;
                      const normCash = (t.cumulativeCash - minCumCash) / cumSpan;
                      const y = 200 - Math.max(0, Math.min(1, normCash)) * 175;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />

                {output.breakEvenMonth > 0 && (
                  <g>
                    <line
                      x1={50 + ((output.breakEvenMonth - 1) / Math.max(1, trajectory.length - 1)) * 530}
                      y1="20"
                      x2={50 + ((output.breakEvenMonth - 1) / Math.max(1, trajectory.length - 1)) * 530}
                      y2="200"
                      stroke="#c0a477"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={50 + ((output.breakEvenMonth - 1) / Math.max(1, trajectory.length - 1)) * 530}
                      y="15"
                      textAnchor="middle"
                      fill="#c0a477"
                      fontSize="9"
                      fontFamily="IBM Plex Mono"
                      fontWeight="bold"
                    >
                      BREAK-EVEN (M{output.breakEvenMonth})
                    </text>
                  </g>
                )}
              </svg>
            </div>
          </div>

          {/* Histogram */}
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  NPV PROBABILITY DENSITY ({params.iterations || 1000} CORRELATED RUNS)
                </h3>
                <p className="text-[11px] text-[#777e80]">
                  Distributions: Growth={params.distributions?.growth}, CAC={params.distributions?.cac}, OpEx={params.distributions?.opex}
                </p>
              </div>
              <div className="mono text-xs text-[#667f72]">P50: ${(output.p50NPV / 1000000).toFixed(2)}M</div>
            </div>

            <div className="h-44 w-full flex items-end space-x-1.5 pt-4">
              {bins.map((bin, i) => {
                const heightPct = (bin.frequency / maxFreq) * 100;
                const isPositive = bin.binMid >= 0;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t transition-all ${
                        isPositive ? 'bg-[#667f72] group-hover:bg-[#88a394]' : 'bg-[#c85a5a] group-hover:bg-[#e06868]'
                      }`}
                    />
                    <div className="hidden group-hover:block absolute -top-10 bg-[#111315] border border-[#e7e2d9]/20 p-1 rounded text-[9px] mono text-[#e7e2d9] whitespace-nowrap z-20">
                      ${(bin.binMid / 1000000).toFixed(2)}M: {bin.frequency} runs
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sensitivity Drivers (Local Elasticity vs Global Variance Contribution) */}
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#e7e2d9]/10">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  TORNADO SENSITIVITY DRIVERS
                </h3>
                <p className="text-[11px] text-[#777e80]">
                  {tornadoMode === 'global'
                    ? 'Global Monte Carlo variance attribution & Pearson NPV correlation across correlated draws.'
                    : 'Local one-at-a-time elasticity (+/- 25% perturbation around active case).'}
                </p>
              </div>
              <div className="flex items-center space-x-1 text-[10px] mono shrink-0">
                <button
                  type="button"
                  onClick={() => setTornadoMode('local')}
                  className={`px-2.5 py-1 rounded border ${
                    tornadoMode === 'local'
                      ? 'bg-[#c0a477] text-[#111315] border-[#c0a477] font-bold'
                      : 'bg-[#111315] text-[#777e80] border-[#e7e2d9]/10'
                  }`}
                >
                  Local (Elasticity)
                </button>
                <button
                  type="button"
                  onClick={() => setTornadoMode('global')}
                  className={`px-2.5 py-1 rounded border ${
                    tornadoMode === 'global'
                      ? 'bg-[#c0a477] text-[#111315] border-[#c0a477] font-bold'
                      : 'bg-[#111315] text-[#777e80] border-[#e7e2d9]/10'
                  }`}
                >
                  Global (Variance %)
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {(() => {
                const activeDrivers =
                  tornadoMode === 'global' && output.globalSensitivityDrivers && output.globalSensitivityDrivers.length > 0
                    ? output.globalSensitivityDrivers
                    : output.sensitivityDrivers;
                const topSpread = Math.max(
                  1,
                  Math.abs(activeDrivers[0]?.p90NPVImpact - activeDrivers[0]?.p10NPVImpact) || 1
                );
                return activeDrivers.map((driver) => {
                  const spread = Math.abs(driver.p90NPVImpact - driver.p10NPVImpact);
                  const widthPct =
                    tornadoMode === 'global' && typeof driver.varianceContributionPct === 'number'
                      ? Math.max(12, Math.min(100, driver.varianceContributionPct))
                      : Math.max(15, Math.min(100, (spread / topSpread) * 100));
                  return (
                    <div key={driver.variable} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-[#e7e2d9] font-medium">{driver.variable}</span>
                        <span className="mono text-[11px] text-[#c0a477]">
                          {tornadoMode === 'global' && typeof driver.varianceContributionPct === 'number'
                            ? `Var: ${driver.varianceContributionPct}% • r=${driver.correlationWithNPV ?? 0}`
                            : `Elasticity: ${driver.elasticity.toFixed(2)}x`}
                        </span>
                      </div>
                      <div className="h-4 bg-[#111315] rounded overflow-hidden flex items-center px-1">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className="h-2 rounded bg-gradient-to-r from-[#c85a5a] via-[#c0a477] to-[#667f72]"
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Side-by-Side Scenario Comparison Matrix */}
          {output.scenarioComparison && output.scenarioComparison.length > 0 && (
            <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
              <div className="pb-2 border-b border-[#e7e2d9]/10">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  SCENARIO COMPARISON MATRIX (SAME SEED #{params.seed || 101})
                </h3>
                <p className="text-[11px] text-[#777e80]">
                  Synchronized comparison across Base, Bull, Bear, and Stress regimes under identical structural assumptions.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e7e2d9]/10 text-[10px] mono text-[#777e80] uppercase">
                      <th className="py-2">Scenario</th>
                      <th className="py-2">Expected NPV</th>
                      <th className="py-2">P10 / P90 NPV</th>
                      <th className="py-2">IRR</th>
                      <th className="py-2">Break-Even</th>
                      <th className="py-2">Prob &gt; 0</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e2d9]/5 mono">
                    {output.scenarioComparison.map((row) => (
                      <tr
                        key={row.scenarioName}
                        onClick={() => setScenario(row.scenarioName)}
                        className={`cursor-pointer transition-colors ${
                          scenario === row.scenarioName ? 'bg-[#c0a477]/10' : 'hover:bg-[#111315]/50'
                        }`}
                      >
                        <td className="py-2 font-sans font-semibold text-[#e7e2d9]">{row.scenarioName}</td>
                        <td className={`py-2 font-bold ${row.expectedNPV >= 0 ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
                          ${(row.expectedNPV / 1000000).toFixed(2)}M
                        </td>
                        <td className="py-2 text-[#777e80]">
                          ${(row.p10NPV / 1000000).toFixed(2)}M / ${(row.p90NPV / 1000000).toFixed(2)}M
                        </td>
                        <td className="py-2 text-[#c0a477]">{row.expectedIRR > -90 ? `${row.expectedIRR}%` : 'Sub-zero'}</td>
                        <td className="py-2 text-[#e7e2d9]">
                          {row.breakEvenMonth > 0 ? `M${row.breakEvenMonth}` : 'Beyond'}
                        </td>
                        <td className="py-2 text-[#667f72]">{row.probabilityOfProfitability}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Col: Levers + Distributions + Cholesky Correlations */}
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
            <div className="flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-[#c0a477]" />
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">QUANTITATIVE LEVERS</h3>
            </div>
            <button onClick={handleResetParams} className="text-xs mono text-[#777e80] hover:text-[#c0a477] flex items-center space-x-1">
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#777e80]">Capital Allocation</span>
                <span className="mono text-[#c0a477] font-semibold">${(params.capitalAllocation / 1000000).toFixed(2)}M</span>
              </div>
              <input
                type="range"
                min={500000}
                max={15000000}
                step={250000}
                value={params.capitalAllocation}
                onChange={(e) => handleParamChange('capitalAllocation', Number(e.target.value))}
                className="w-full accent-[#c0a477]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#777e80]">Annual Growth Rate</span>
                <span className="mono text-[#e7e2d9] font-semibold">{params.annualGrowthRate}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={1}
                value={params.annualGrowthRate}
                onChange={(e) => handleParamChange('annualGrowthRate', Number(e.target.value))}
                className="w-full accent-[#c0a477]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#777e80]">Blended CAC</span>
                <span className="mono text-[#c0a477] font-semibold">${params.cac}</span>
              </div>
              <input
                type="range"
                min={400}
                max={3500}
                step={50}
                value={params.cac}
                onChange={(e) => handleParamChange('cac', Number(e.target.value))}
                className="w-full accent-[#c0a477]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#777e80]">Lead Conversion</span>
                <span className="mono text-[#e7e2d9] font-semibold">{params.conversionRate}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.1}
                value={params.conversionRate}
                onChange={(e) => handleParamChange('conversionRate', Number(e.target.value))}
                className="w-full accent-[#c0a477]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#777e80]">Monthly OpEx</span>
                <span className="mono text-[#e7e2d9] font-semibold">${(params.opex / 1000).toFixed(0)}k/mo</span>
              </div>
              <input
                type="range"
                min={20000}
                max={300000}
                step={5000}
                value={params.opex}
                onChange={(e) => handleParamChange('opex', Number(e.target.value))}
                className="w-full accent-[#c0a477]"
              />
            </div>

            {/* Corporate Tax, Working Capital & Debt Structure */}
            <div className="pt-2 border-t border-[#e7e2d9]/10 space-y-2.5">
              <div className="mono text-[10px] uppercase text-[#c0a477]">FCF Tax, Working Capital & Debt</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#777e80]">Tax Rate</span>
                    <span className="mono text-[#e7e2d9]">{params.taxRatePct ?? 21}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={params.taxRatePct ?? 21}
                    onChange={(e) => handleParamChange('taxRatePct', Number(e.target.value))}
                    className="w-full accent-[#c0a477]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#777e80]">Working Cap</span>
                    <span className="mono text-[#e7e2d9]">{params.workingCapitalPct ?? 8}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    step={1}
                    value={params.workingCapitalPct ?? 8}
                    onChange={(e) => handleParamChange('workingCapitalPct', Number(e.target.value))}
                    className="w-full accent-[#c0a477]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#777e80]">Debt Principal</span>
                    <span className="mono text-[#c0a477]">${((params.debtFinancing ?? 0) / 1000000).toFixed(2)}M</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5000000}
                    step={250000}
                    value={params.debtFinancing ?? 0}
                    onChange={(e) => handleParamChange('debtFinancing', Number(e.target.value))}
                    className="w-full accent-[#c0a477]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#777e80]">Debt Coupon</span>
                    <span className="mono text-[#e7e2d9]">{params.debtInterestRatePct ?? 6.5}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={18}
                    step={0.5}
                    value={params.debtInterestRatePct ?? 6.5}
                    onChange={(e) => handleParamChange('debtInterestRatePct', Number(e.target.value))}
                    className="w-full accent-[#c0a477]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#e7e2d9]/10">
              <div>
                <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">Iterations</label>
                <select
                  value={params.iterations || 1000}
                  onChange={(e) => handleParamChange('iterations', Number(e.target.value))}
                  className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-2 py-1 text-xs mono text-[#e7e2d9]"
                >
                  <option value={500}>500 runs</option>
                  <option value={1000}>1,000 runs</option>
                  <option value={2500}>2,500 runs</option>
                  <option value={5000}>5,000 runs</option>
                </select>
              </div>
              <div>
                <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">PRNG Seed</label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={params.seed || 101}
                  onChange={(e) => handleParamChange('seed', Number(e.target.value) || 101)}
                  className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-2 py-1 text-xs mono text-[#c0a477]"
                />
              </div>
            </div>

            {/* Distributions */}
            <div className="pt-2 border-t border-[#e7e2d9]/10 space-y-2">
              <div className="mono text-[10px] uppercase text-[#c0a477]">Stochastic Distributions</div>
              <div className="grid grid-cols-3 gap-2">
                {(['growth', 'cac', 'opex'] as const).map((field) => (
                  <div key={field}>
                    <label className="mono text-[10px] text-[#777e80] uppercase block mb-1">{field}</label>
                    <select
                      value={params.distributions?.[field] || 'normal'}
                      onChange={(e) => handleDistributionChange(field, e.target.value as DistributionType)}
                      className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-1.5 py-1 text-[11px] text-[#e7e2d9]"
                    >
                      <option value="normal">Normal</option>
                      <option value="lognormal">Lognormal</option>
                      <option value="uniform">Uniform</option>
                      <option value="triangular">Triangular</option>
                      <option value="discrete">Discrete</option>
                    </select>
                  </div>
                ))}
              </div>
              {Object.values(params.distributions || {}).includes('discrete') && (
                <div className="p-2 rounded bg-[#111315] border border-[#c0a477]/25 text-[10px] mono text-[#777e80]">
                  Empirical Discrete Buckets:{' '}
                  {(params.distributions?.discreteWeights || DEFAULT_DISCRETE_BUCKETS)
                    .map((b) => `${b.multiplier}x (${Math.round(b.probability * 100)}%)`)
                    .join(' | ')}
                </div>
              )}
            </div>

            {/* Cholesky Correlations */}
            <div className="pt-2 border-t border-[#e7e2d9]/10 space-y-2">
              <div className="mono text-[10px] uppercase text-[#c0a477]">Cholesky Correlation Matrix</div>
              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#777e80]">ρ(Growth, CAC)</span>
                  <span className="mono text-[#e7e2d9]">{params.correlations?.growthCac ?? 0.25}</span>
                </div>
                <input
                  type="range"
                  min={-0.8}
                  max={0.8}
                  step={0.05}
                  value={params.correlations?.growthCac ?? 0.25}
                  onChange={(e) => handleCorrelationChange('growthCac', Number(e.target.value))}
                  className="w-full accent-[#c0a477]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#777e80]">ρ(Growth, OpEx)</span>
                  <span className="mono text-[#e7e2d9]">{params.correlations?.growthOpex ?? 0.35}</span>
                </div>
                <input
                  type="range"
                  min={-0.8}
                  max={0.8}
                  step={0.05}
                  value={params.correlations?.growthOpex ?? 0.35}
                  onChange={(e) => handleCorrelationChange('growthOpex', Number(e.target.value))}
                  className="w-full accent-[#c0a477]"
                />
              </div>
            </div>
          </div>

          <div className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 text-[11px] text-[#777e80] space-y-2">
            <div className="flex items-center space-x-1 text-[#c0a477] font-mono font-semibold uppercase">
              <Info className="w-3.5 h-3.5" />
              <span>Model Notes & Caveats</span>
            </div>
            <div>{output.modelNotes}</div>
            {output.modelCaveats && output.modelCaveats.length > 0 && (
              <ul className="space-y-1 pt-1.5 border-t border-[#e7e2d9]/10 text-[10px] text-[#777e80]">
                {output.modelCaveats.map((cav, idx) => (
                  <li key={idx}>• {cav}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Saved Runs History */}
      {savedRuns.length > 0 && (
        <div className="p-5 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-3">
          <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
            PERSISTED SIMULATION RUNS FOR {decision?.code || 'WORKSPACE'} ({savedRuns.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e7e2d9]/10 text-[10px] mono text-[#777e80] uppercase">
                  <th className="py-2">Scenario</th>
                  <th className="py-2">Seed / Iter</th>
                  <th className="py-2">Expected NPV</th>
                  <th className="py-2">IRR</th>
                  <th className="py-2">LTV/CAC</th>
                  <th className="py-2">Prob &gt; 0</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e2d9]/5 mono">
                {savedRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="py-2 font-sans font-medium text-[#e7e2d9]">{run.scenarioName}</td>
                    <td className="py-2 text-[#777e80]">#{run.seed} / {run.iterations}</td>
                    <td className="py-2 text-[#c0a477]">${(run.output.expectedNPV / 1000000).toFixed(2)}M</td>
                    <td className="py-2 text-[#e7e2d9]">{run.output.expectedIRR}%</td>
                    <td className="py-2 text-[#e7e2d9]">{run.output.ltvCacRatio ?? '—'}x</td>
                    <td className="py-2 text-[#667f72]">{run.output.probabilityOfProfitability}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
