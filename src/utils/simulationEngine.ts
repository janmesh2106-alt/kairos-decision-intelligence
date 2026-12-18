/**
 * KAIROS v1.0 // Quantitative Simulation & Correlated Monte Carlo Engine
 * Pure deterministic financial & stochastic modeling algorithms:
 * - Seeded Lehmer PRNG
 * - Cholesky correlation decomposition (3x3 PSD validated)
 * - Normal, Lognormal, Uniform, Triangular, and Discrete empirical distributions
 * - Full Free Cash Flow (EBIT, corporate tax, incremental working capital, debt interest)
 * - Local (one-at-a-time) vs Global (variance-based correlated sample) Tornado sensitivity
 * - Side-by-side scenario comparison & convergence diagnostics
 */

import {
  ConvergenceDiagnostics,
  Decision,
  DiscreteBucket,
  DistributionType,
  MonthlyCashflowPoint,
  SavedSimulationRun,
  ScenarioComparisonEntry,
  SensitivityDriver,
  SimulationCorrelationsConfig,
  SimulationDistributionBin,
  SimulationOutput,
  SimulationParameters,
} from '../types/kairos';

export const SIMULATION_MODEL_VERSION = 'kairos-quant-v1.1';

export const DEFAULT_DISCRETE_BUCKETS: DiscreteBucket[] = [
  { multiplier: 0.72, probability: 0.2 },
  { multiplier: 1.0, probability: 0.55 },
  { multiplier: 1.28, probability: 0.25 },
];

// Seeded pseudorandom generator for deterministic reproducible simulations
export function createPseudoRandom(seed: number = 42) {
  let s = Math.abs(Math.floor(seed)) % 2147483647;
  if (s <= 0) s += 2147483646;
  return function next(): number {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Box-Muller transform for standard normal distribution samples
export function standardNormal(randomFn: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = randomFn();
  while (v === 0) v = randomFn();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Standard normal CDF approximation (Abramowitz & Stegun) for Gaussian copula transformation
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.3193815 +
      t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/**
 * Validates and computes lower-triangular 3x3 Cholesky decomposition L such that L * L^T = R.
 * Variables: [0]=Growth, [1]=CAC, [2]=OpEx
 */
export function choleskyDecompose3x3(correlations?: SimulationCorrelationsConfig): {
  matrix: number[][];
  valid: boolean;
} {
  const rho12 = Math.max(-0.9, Math.min(0.9, correlations?.growthCac ?? 0.25));
  const rho13 = Math.max(-0.9, Math.min(0.9, correlations?.growthOpex ?? 0.35));
  const rho23 = Math.max(-0.9, Math.min(0.9, correlations?.cacOpex ?? 0.2));

  const l00 = 1;
  const l10 = rho12;
  const l20 = rho13;

  const diag1Sq = 1 - l10 * l10;
  if (diag1Sq <= 1e-6) {
    return {
      matrix: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      valid: false,
    };
  }
  const l11 = Math.sqrt(diag1Sq);
  const l21 = (rho23 - l20 * l10) / l11;
  const diag2Sq = 1 - l20 * l20 - l21 * l21;

  if (diag2Sq <= 1e-6) {
    return {
      matrix: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      valid: false,
    };
  }
  const l22 = Math.sqrt(diag2Sq);

  return {
    matrix: [
      [l00, 0, 0],
      [l10, l11, 0],
      [l20, l21, l22],
    ],
    valid: true,
  };
}

/**
 * Transform a correlated standard normal sample z into a multiplier around 1.0
 * according to the chosen probability distribution (Normal, Lognormal, Uniform, Triangular, Discrete).
 */
export function mapStandardNormalToMultiplier(
  z: number,
  sigma: number,
  distribution: DistributionType = 'normal',
  minClamp: number = 0.25,
  maxClamp: number = 3.0,
  discreteWeights?: DiscreteBucket[]
): number {
  let multiplier = 1.0;

  if (distribution === 'normal') {
    multiplier = 1.0 + z * sigma;
  } else if (distribution === 'lognormal') {
    // Mean-adjusted lognormal so E[M] = 1.0
    const logSigma = Math.sqrt(Math.log(1 + sigma * sigma));
    const logMu = -0.5 * logSigma * logSigma;
    multiplier = Math.exp(logMu + logSigma * z);
  } else if (distribution === 'uniform') {
    const u = normalCdf(z);
    const halfWidth = Math.sqrt(3) * sigma; // matches variance sigma^2
    multiplier = 1 - halfWidth + 2 * halfWidth * u;
  } else if (distribution === 'triangular') {
    const u = normalCdf(z);
    const halfWidth = Math.sqrt(6) * sigma; // symmetric triangular [-h, 0, +h]
    const a = 1 - halfWidth;
    const b = 1 + halfWidth;
    const c = 1;
    const f = (c - a) / (b - a);
    if (u < f) {
      multiplier = a + Math.sqrt(u * (b - a) * (c - a));
    } else {
      multiplier = b - Math.sqrt((1 - u) * (b - a) * (b - c));
    }
  } else if (distribution === 'discrete') {
    const u = normalCdf(z);
    const buckets =
      discreteWeights && discreteWeights.length > 0 ? discreteWeights : DEFAULT_DISCRETE_BUCKETS;
    const totalWeight = buckets.reduce((sum, b) => sum + Math.max(0, b.probability), 0) || 1;
    let cumulative = 0;
    multiplier = buckets[buckets.length - 1].multiplier;
    for (const bucket of buckets) {
      cumulative += Math.max(0, bucket.probability) / totalWeight;
      if (u <= cumulative) {
        multiplier = bucket.multiplier;
        break;
      }
    }
  }

  return Math.max(minClamp, Math.min(maxClamp, multiplier));
}

/**
 * Calculates Net Present Value (NPV) for a series of monthly cash flows
 * with an annual discount rate.
 */
export function calculateNPV(
  initialOutlay: number,
  monthlyCashflows: number[],
  annualDiscountRatePct: number
): number {
  const monthlyRate = annualDiscountRatePct / 100 / 12;
  let npv = -initialOutlay;

  for (let i = 0; i < monthlyCashflows.length; i++) {
    const t = i + 1;
    npv += monthlyCashflows[i] / Math.pow(1 + monthlyRate, t);
  }

  return Math.round(npv);
}

/**
 * Calculates approximate IRR (Internal Rate of Return) as an annualized percentage.
 */
export function approximateIRR(
  initialOutlay: number,
  monthlyCashflows: number[],
  iterations: number = 24
): number {
  if (initialOutlay <= 0 || monthlyCashflows.length === 0) return 0;
  const totalInflow = monthlyCashflows.reduce((a, b) => a + b, 0);
  if (totalInflow <= initialOutlay) {
    const ratio = totalInflow / Math.max(1, initialOutlay);
    return Math.max(-50, Math.round((ratio - 1) * 20 * 10) / 10);
  }

  let rate = 0.12;
  for (let iter = 0; iter < iterations; iter++) {
    const mRate = rate / 12;
    let npv = -initialOutlay;
    let dNpv = 0;

    for (let t = 1; t <= monthlyCashflows.length; t++) {
      const denom = Math.pow(1 + mRate, t);
      npv += monthlyCashflows[t - 1] / denom;
      dNpv -= (t * monthlyCashflows[t - 1]) / (12 * Math.pow(1 + mRate, t + 1));
    }

    if (Math.abs(dNpv) < 1e-6) break;
    const newRate = rate - npv / dNpv;
    if (isNaN(newRate) || !isFinite(newRate)) break;
    rate = Math.max(-0.95, Math.min(5.0, newRate));
    if (Math.abs(npv) < 10) break;
  }

  return Math.round(rate * 1000) / 10;
}

/**
 * Computes single-month Free Cash Flow accounting for COGS, CAC, OpEx, Hiring,
 * Corporate Tax on positive EBIT, Incremental Working Capital, and Debt Interest Service.
 */
function computeMonthlyCashflowBreakdown(input: {
  prevRevenue: number;
  currentRevenue: number;
  cogsRatio: number;
  cac: number;
  conversionRate: number;
  opex: number;
  hiringCosts: number;
  taxRateRatio: number;
  workingCapitalRatio: number;
  monthlyDebtInterest: number;
}) {
  const variableCosts =
    input.currentRevenue * input.cogsRatio + input.cac * (input.conversionRate / 100) * 12;
  const fixedCosts = input.opex + input.hiringCosts / 12;
  const totalCosts = variableCosts + fixedCosts;
  const ebit = input.currentRevenue - totalCosts;
  const taxableIncome = Math.max(0, ebit - input.monthlyDebtInterest);
  const taxExpense = taxableIncome * input.taxRateRatio;
  const workingCapitalDelta = Math.max(0, input.currentRevenue - input.prevRevenue) * input.workingCapitalRatio;
  const netCashflow = ebit - taxExpense - workingCapitalDelta - input.monthlyDebtInterest;

  return {
    totalCosts,
    ebit,
    taxExpense,
    workingCapitalDelta,
    debtService: input.monthlyDebtInterest,
    netCashflow,
  };
}

/**
 * Generates monthly cashflow trajectory over project duration.
 * Initial equity outlay is reduced by any debtFinancing proceeds (while debt service accrues monthly).
 */
export function generateMonthlyTrajectory(
  params: SimulationParameters,
  scenarioMultiplier: { growthMult: number; costMult: number } = { growthMult: 1.0, costMult: 1.0 }
): MonthlyCashflowPoint[] {
  const trajectory: MonthlyCashflowPoint[] = [];
  const duration = Math.max(6, Math.min(60, params.projectDurationMonths || 24));
  const monthlyGrowth = (params.annualGrowthRate / 100 / 12) * scenarioMultiplier.growthMult;
  const grossMarginRatio = Math.max(0.1, Math.min(0.95, (params.grossMarginPct ?? 72) / 100));
  const cogsRatio = 1 - grossMarginRatio;
  const taxRateRatio = Math.max(0, Math.min(0.5, (params.taxRatePct ?? 21) / 100));
  const workingCapitalRatio = Math.max(0, Math.min(0.35, (params.workingCapitalPct ?? 8) / 100));
  const debtPrincipal = Math.max(0, params.debtFinancing ?? 0);
  const monthlyDebtInterest =
    debtPrincipal > 0 ? (debtPrincipal * Math.max(0, params.debtInterestRatePct ?? 6.5)) / 100 / 12 : 0;
  const netInitialOutlay = Math.max(0, params.capitalAllocation - debtPrincipal);

  let currentRevenue = params.baseRevenue;
  let cumulativeCash = -netInitialOutlay;

  for (let month = 1; month <= duration; month++) {
    const prevRevenue = currentRevenue;
    currentRevenue = currentRevenue * (1 + monthlyGrowth);
    const breakdown = computeMonthlyCashflowBreakdown({
      prevRevenue,
      currentRevenue,
      cogsRatio,
      cac: params.cac,
      conversionRate: params.conversionRate,
      opex: params.opex * scenarioMultiplier.costMult,
      hiringCosts: params.hiringCosts,
      taxRateRatio,
      workingCapitalRatio,
      monthlyDebtInterest,
    });
    cumulativeCash += breakdown.netCashflow;

    trajectory.push({
      month,
      revenue: Math.round(currentRevenue),
      operatingCosts: Math.round(breakdown.totalCosts),
      ebit: Math.round(breakdown.ebit),
      taxExpense: Math.round(breakdown.taxExpense),
      workingCapitalDelta: Math.round(breakdown.workingCapitalDelta),
      debtService: Math.round(breakdown.debtService),
      netCashflow: Math.round(breakdown.netCashflow),
      cumulativeCash: Math.round(cumulativeCash),
      fcf: Math.round(breakdown.netCashflow),
    });
  }

  return trajectory;
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  return denom > 1e-9 ? num / denom : 0;
}

/**
 * Runs a correlated deterministic Monte Carlo simulation with configurable distributions,
 * global sample tracking for variance attribution, and convergence telemetry.
 */
export function runMonteCarloSimulation(
  params: SimulationParameters,
  iterations: number = 1000,
  seed: number = 1337,
  scenarioConfig: { growthMult: number; costMult: number } = { growthMult: 1.0, costMult: 1.0 }
): {
  npvRuns: number[];
  p10: number;
  p50: number;
  p90: number;
  probabilityOfProfitability: number;
  distributionBins: SimulationDistributionBin[];
  convergence: ConvergenceDiagnostics;
  globalSensitivityDrivers: SensitivityDriver[];
} {
  const safeIterations = Math.max(100, Math.min(5000, Math.round(iterations)));
  const random = createPseudoRandom(seed);
  const { matrix: chol, valid: correlationMatrixValid } = choleskyDecompose3x3(params.correlations);

  const distGrowth = params.distributions?.growth ?? 'normal';
  const distCac = params.distributions?.cac ?? 'lognormal';
  const distOpex = params.distributions?.opex ?? 'triangular';
  const discreteWeights = params.distributions?.discreteWeights;

  const grossMarginRatio = Math.max(0.1, Math.min(0.95, (params.grossMarginPct ?? 72) / 100));
  const cogsRatio = 1 - grossMarginRatio;
  const taxRateRatio = Math.max(0, Math.min(0.5, (params.taxRatePct ?? 21) / 100));
  const workingCapitalRatio = Math.max(0, Math.min(0.35, (params.workingCapitalPct ?? 8) / 100));
  const debtPrincipal = Math.max(0, params.debtFinancing ?? 0);
  const monthlyDebtInterest =
    debtPrincipal > 0 ? (debtPrincipal * Math.max(0, params.debtInterestRatePct ?? 6.5)) / 100 / 12 : 0;
  const netInitialOutlay = Math.max(0, params.capitalAllocation - debtPrincipal);

  const npvRuns: number[] = [];
  const sampleGrowthMults: number[] = [];
  const sampleCacMults: number[] = [];
  const sampleOpexMults: number[] = [];

  let runningSum = 0;
  let runningMeanMidpoint = 0;
  const midpointIdx = Math.floor(safeIterations / 2);

  for (let i = 0; i < safeIterations; i++) {
    const z1 = standardNormal(random);
    const z2 = standardNormal(random);
    const z3 = standardNormal(random);

    // Correlated standard normals via Cholesky L * Z
    const c1 = chol[0][0] * z1;
    const c2 = chol[1][0] * z1 + chol[1][1] * z2;
    const c3 = chol[2][0] * z1 + chol[2][1] * z2 + chol[2][2] * z3;

    const growthVariation = mapStandardNormalToMultiplier(c1, 0.18, distGrowth, 0.2, 2.5, discreteWeights);
    const cacVariation = mapStandardNormalToMultiplier(c2, 0.22, distCac, 0.5, 2.5, discreteWeights);
    const opexVariation = mapStandardNormalToMultiplier(c3, 0.12, distOpex, 0.65, 1.8, discreteWeights);

    sampleGrowthMults.push(growthVariation);
    sampleCacMults.push(cacVariation);
    sampleOpexMults.push(opexVariation);

    const duration = Math.max(6, Math.min(60, params.projectDurationMonths || 24));
    const monthlyRate = params.interestRate / 100 / 12;
    const monthlyGrowth = (params.annualGrowthRate / 100 / 12) * scenarioConfig.growthMult * growthVariation;

    let currentRev = params.baseRevenue;
    let runNPV = -netInitialOutlay;

    for (let t = 1; t <= duration; t++) {
      const prevRev = currentRev;
      currentRev = currentRev * (1 + monthlyGrowth);
      const breakdown = computeMonthlyCashflowBreakdown({
        prevRevenue: prevRev,
        currentRevenue: currentRev,
        cogsRatio,
        cac: params.cac * cacVariation,
        conversionRate: params.conversionRate,
        opex: params.opex * scenarioConfig.costMult * opexVariation,
        hiringCosts: params.hiringCosts,
        taxRateRatio,
        workingCapitalRatio,
        monthlyDebtInterest,
      });
      runNPV += breakdown.netCashflow / Math.pow(1 + monthlyRate, t);
    }

    const roundedRun = Math.round(runNPV);
    npvRuns.push(roundedRun);
    runningSum += roundedRun;
    if (i + 1 === midpointIdx) {
      runningMeanMidpoint = runningSum / midpointIdx;
    }
  }

  const runningMeanFinal = runningSum / safeIterations;
  const varianceSum = npvRuns.reduce((acc, v) => acc + Math.pow(v - runningMeanFinal, 2), 0);
  const stdDev = Math.sqrt(varianceSum / Math.max(1, safeIterations - 1));
  const standardErrorNPV = Math.round(stdDev / Math.sqrt(safeIterations));
  const relativeDriftPct =
    Math.abs(runningMeanFinal) > 1
      ? Math.round((Math.abs(runningMeanFinal - runningMeanMidpoint) / Math.abs(runningMeanFinal)) * 1000) / 10
      : 0;

  const sortedRuns = [...npvRuns].sort((a, b) => a - b);

  const p10Index = Math.floor(safeIterations * 0.1);
  const p50Index = Math.floor(safeIterations * 0.5);
  const p90Index = Math.floor(safeIterations * 0.9);

  const p10 = sortedRuns[p10Index];
  const p50 = sortedRuns[p50Index];
  const p90 = sortedRuns[p90Index];

  const profitableCount = sortedRuns.filter((v) => v > 0).length;
  const probabilityOfProfitability = Math.round((profitableCount / safeIterations) * 1000) / 10;

  const minVal = sortedRuns[0];
  const maxVal = sortedRuns[sortedRuns.length - 1];
  const binCount = 20;
  const binWidth = (maxVal - minVal) / binCount || 1;
  const distributionBins: SimulationDistributionBin[] = [];

  for (let b = 0; b < binCount; b++) {
    const binMin = minVal + b * binWidth;
    const binMax = binMin + binWidth;
    const inBin = sortedRuns.filter((v) => v >= binMin && (b === binCount - 1 ? v <= binMax : v < binMax));
    distributionBins.push({
      binMin: Math.round(binMin),
      binMax: Math.round(binMax),
      binMid: Math.round((binMin + binMax) / 2),
      frequency: inBin.length,
      percentile: Math.round(((b + 1) / binCount) * 100),
    });
  }

  // Global variance-based sensitivity across correlated Monte Carlo samples
  const rawCorrs = [
    {
      variable: 'Annual Growth Rate (Stochastic)',
      baseValue: params.annualGrowthRate,
      unit: '%',
      samples: sampleGrowthMults,
      r: pearsonCorrelation(sampleGrowthMults, npvRuns),
    },
    {
      variable: 'Customer Acquisition Cost (Stochastic)',
      baseValue: params.cac,
      unit: 'USD',
      samples: sampleCacMults,
      r: pearsonCorrelation(sampleCacMults, npvRuns),
    },
    {
      variable: 'Operating Expenses (Stochastic)',
      baseValue: params.opex,
      unit: 'USD/mo',
      samples: sampleOpexMults,
      r: pearsonCorrelation(sampleOpexMults, npvRuns),
    },
  ];

  const totalR2 = rawCorrs.reduce((sum, item) => sum + item.r * item.r, 0) || 1;
  const globalSensitivityDrivers: SensitivityDriver[] = rawCorrs
    .map((item) => {
      const paired = item.samples
        .map((m, idx) => ({ m, npv: npvRuns[idx] }))
        .sort((a, b) => a.m - b.m);
      const lowSlice = paired.slice(0, Math.max(1, Math.floor(paired.length * 0.1)));
      const highSlice = paired.slice(Math.max(0, Math.floor(paired.length * 0.9)));
      const lowMean = Math.round(lowSlice.reduce((s, p) => s + p.npv, 0) / lowSlice.length);
      const highMean = Math.round(highSlice.reduce((s, p) => s + p.npv, 0) / highSlice.length);
      const rRounded = Math.round(item.r * 1000) / 1000;
      const varianceContributionPct = Math.round(((item.r * item.r) / totalR2) * 1000) / 10;

      return {
        variable: item.variable,
        baseValue: item.baseValue,
        unit: item.unit,
        p10NPVImpact: lowMean,
        p90NPVImpact: highMean,
        elasticity: Math.abs(rRounded),
        mode: 'global' as const,
        correlationWithNPV: rRounded,
        varianceContributionPct,
      };
    })
    .sort((a, b) => (b.varianceContributionPct || 0) - (a.varianceContributionPct || 0));

  return {
    npvRuns: sortedRuns,
    p10,
    p50,
    p90,
    probabilityOfProfitability,
    distributionBins,
    convergence: {
      iterations: safeIterations,
      seed,
      runningMeanMidpoint: Math.round(runningMeanMidpoint),
      runningMeanFinal: Math.round(runningMeanFinal),
      relativeDriftPct,
      standardErrorNPV,
      converged: relativeDriftPct <= 5.0,
      correlationMatrixValid,
    },
    globalSensitivityDrivers,
  };
}

/**
 * Calculates local one-at-a-time sensitivity elasticity (Tornado factors) for key drivers.
 */
export function calculateSensitivity(params: SimulationParameters): SensitivityDriver[] {
  const baseTrajectory = generateMonthlyTrajectory(params);
  const baseCashflows = baseTrajectory.map((t) => t.netCashflow);
  const netOutlay = Math.max(0, params.capitalAllocation - Math.max(0, params.debtFinancing ?? 0));
  const baseNPV = calculateNPV(netOutlay, baseCashflows, params.interestRate);

  const testDrivers: { name: string; key: keyof SimulationParameters; unit: string; delta: number }[] = [
    { name: 'Customer Acquisition Cost (CAC)', key: 'cac', unit: 'USD', delta: 0.25 },
    { name: 'Annual Growth Rate', key: 'annualGrowthRate', unit: '%', delta: 0.25 },
    { name: 'Operating Expenses (OpEx)', key: 'opex', unit: 'USD/mo', delta: 0.2 },
    { name: 'Conversion Rate', key: 'conversionRate', unit: '%', delta: 0.3 },
    { name: 'Initial Capital Outlay', key: 'capitalAllocation', unit: 'USD', delta: 0.2 },
    { name: 'Interest / Discount Rate', key: 'interestRate', unit: '%', delta: 0.3 },
  ];

  return testDrivers
    .map((driver) => {
      const origVal = Number(params[driver.key]);

      const lowParams = { ...params, [driver.key]: origVal * (1 - driver.delta) };
      const lowTraj = generateMonthlyTrajectory(lowParams);
      const lowOutlay = Math.max(0, lowParams.capitalAllocation - Math.max(0, lowParams.debtFinancing ?? 0));
      const lowNPV = calculateNPV(
        lowOutlay,
        lowTraj.map((t) => t.netCashflow),
        lowParams.interestRate
      );

      const highParams = { ...params, [driver.key]: origVal * (1 + driver.delta) };
      const highTraj = generateMonthlyTrajectory(highParams);
      const highOutlay = Math.max(0, highParams.capitalAllocation - Math.max(0, highParams.debtFinancing ?? 0));
      const highNPV = calculateNPV(
        highOutlay,
        highTraj.map((t) => t.netCashflow),
        highParams.interestRate
      );

      const impactSpread = Math.abs(highNPV - lowNPV);
      const elasticity = baseNPV !== 0 ? Math.round((impactSpread / Math.abs(baseNPV)) * 100) / 100 : 1.0;

      return {
        variable: driver.name,
        baseValue: origVal,
        unit: driver.unit,
        p10NPVImpact: lowNPV,
        p90NPVImpact: highNPV,
        elasticity,
        mode: 'local' as const,
      };
    })
    .sort((a, b) => Math.abs(b.p90NPVImpact - b.p10NPVImpact) - Math.abs(a.p90NPVImpact - a.p10NPVImpact));
}

const SCENARIO_CONFIGS: Record<
  'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test',
  { growthMult: number; costMult: number; defaultSeed: number }
> = {
  'Base Case': { growthMult: 1.0, costMult: 1.0, defaultSeed: 101 },
  'Bull Case': { growthMult: 1.35, costMult: 0.88, defaultSeed: 202 },
  'Bear Case': { growthMult: 0.65, costMult: 1.25, defaultSeed: 303 },
  'Stress Test': { growthMult: 0.35, costMult: 1.5, defaultSeed: 404 },
};

function runCoreScenarioMetrics(
  params: SimulationParameters,
  scenario: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test',
  iterationsOverride?: number
) {
  const scenarioConfig = SCENARIO_CONFIGS[scenario];
  const seed = params.seed ?? scenarioConfig.defaultSeed;
  const iterations = iterationsOverride ?? params.iterations ?? 1000;
  const debtPrincipal = Math.max(0, params.debtFinancing ?? 0);
  const netInitialOutlay = Math.max(0, params.capitalAllocation - debtPrincipal);

  const trajectory = generateMonthlyTrajectory(params, scenarioConfig);
  const cashflows = trajectory.map((t) => t.netCashflow);
  const npv = calculateNPV(netInitialOutlay, cashflows, params.interestRate);
  const irr = approximateIRR(netInitialOutlay, cashflows);
  const breakEvenPoint = trajectory.find((t) => t.cumulativeCash >= 0);
  const breakEvenMonth = breakEvenPoint ? breakEvenPoint.month : -1;
  const fcfYear1 = Math.round(trajectory.slice(0, 12).reduce((sum, pt) => sum + pt.netCashflow, 0));
  const monteCarlo = runMonteCarloSimulation(params, iterations, seed, scenarioConfig);

  return {
    scenarioConfig,
    seed,
    iterations,
    trajectory,
    npv,
    irr,
    breakEvenMonth,
    fcfYear1,
    monteCarlo,
  };
}

/**
 * Runs all four standard scenarios (Base, Bull, Bear, Stress) deterministically for side-by-side comparison.
 */
export function compareScenarioRuns(
  params: SimulationParameters,
  comparisonIterations: number = 400
): ScenarioComparisonEntry[] {
  const scenarios: ('Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test')[] = [
    'Base Case',
    'Bull Case',
    'Bear Case',
    'Stress Test',
  ];
  return scenarios.map((scenarioName) => {
    const res = runCoreScenarioMetrics(params, scenarioName, Math.min(comparisonIterations, params.iterations ?? 1000));
    return {
      scenarioName,
      expectedNPV: res.npv,
      expectedIRR: res.irr,
      breakEvenMonth: res.breakEvenMonth,
      probabilityOfProfitability: res.monteCarlo.probabilityOfProfitability,
      p10NPV: res.monteCarlo.p10,
      p50NPV: res.monteCarlo.p50,
      p90NPV: res.monteCarlo.p90,
      fcfYear1: res.fcfYear1,
    };
  });
}

/**
 * Execute full scenario analysis suite with expanded unit economics, global & local sensitivity,
 * side-by-side scenario matrix, convergence diagnostics, and explicit modeling caveats.
 */
export function runScenarioAnalysis(
  params: SimulationParameters,
  scenario: 'Base Case' | 'Bull Case' | 'Bear Case' | 'Stress Test' = 'Base Case',
  options: { includeScenarioComparison?: boolean } = {}
): SimulationOutput {
  const grossMarginPct = params.grossMarginPct ?? 72;
  const monthlyChurnPct = Math.max(0.4, params.monthlyChurnPct ?? 2.2);
  const core = runCoreScenarioMetrics(params, scenario);

  // Unit economics calculations
  const avgMonthlyAccountValue = Math.max(250, params.baseRevenue / 120);
  const ltv = Math.round((avgMonthlyAccountValue * (grossMarginPct / 100)) / (monthlyChurnPct / 100));
  const ltvCacRatio = params.cac > 0 ? Math.round((ltv / params.cac) * 100) / 100 : 0;
  const monthlyGrossProfitPerAccount = avgMonthlyAccountValue * (grossMarginPct / 100);
  const paybackMonths =
    monthlyGrossProfitPerAccount > 0 ? Math.round((params.cac / monthlyGrossProfitPerAccount) * 10) / 10 : -1;

  const sensitivity = calculateSensitivity(params);
  const scenarioComparison =
    options.includeScenarioComparison !== false ? compareScenarioRuns(params, 350) : undefined;

  const distSummary = `${params.distributions?.growth ?? 'normal'}/${params.distributions?.cac ?? 'lognormal'}/${params.distributions?.opex ?? 'triangular'}`;
  const modelCaveats = [
    'Outputs are strictly conditional on user-configured input distributions, Cholesky correlation matrix, and unit-economic stationarity.',
    'Black-swan regime breaks (regulatory bans, sudden competitive zero-pricing, or structural churn spikes) are bounded outside continuous tails unless modeled explicitly via Stress Test or Discrete shocks.',
    `Tax rate (${params.taxRatePct ?? 21}%), incremental working capital (${params.workingCapitalPct ?? 8}%), and debt interest (${params.debtInterestRatePct ?? 6.5}% on $${Math.round((params.debtFinancing ?? 0) / 1000)}K debt) assume stable monthly accrual.`,
  ];
  if (!core.monteCarlo.convergence.correlationMatrixValid) {
    modelCaveats.unshift(
      'Configured correlation matrix failed positive semi-definite (Cholesky) validation; simulation fell back to identity correlations.'
    );
  }

  return {
    scenarioName: scenario,
    expectedNPV: core.npv,
    expectedIRR: core.irr,
    breakEvenMonth: core.breakEvenMonth,
    probabilityOfProfitability: core.monteCarlo.probabilityOfProfitability,
    p10NPV: core.monteCarlo.p10,
    p50NPV: core.monteCarlo.p50,
    p90NPV: core.monteCarlo.p90,
    ltv,
    ltvCacRatio,
    grossMarginPct,
    paybackMonths,
    fcfYear1: core.fcfYear1,
    modelVersion: SIMULATION_MODEL_VERSION,
    convergence: core.monteCarlo.convergence,
    monthlyTrajectory: core.trajectory,
    distributionBins: core.monteCarlo.distributionBins,
    sensitivityDrivers: sensitivity,
    globalSensitivityDrivers: core.monteCarlo.globalSensitivityDrivers,
    scenarioComparison,
    modelCaveats,
    calculatedAt: new Date().toISOString(),
    modelNotes: `Correlated Monte Carlo (${core.monteCarlo.convergence.iterations} runs, Seed ${core.seed}, ${distSummary}) via Cholesky decomposition.`,
  };
}

/**
 * Derives decision-specific Monte Carlo parameters from the latest saved run
 * or scales realistic baseline economics from the decision's capital allocation,
 * horizon, risk tolerance, and industry profile.
 */
export function deriveSimulationParamsForDecision(
  decision?: Decision | null,
  savedRuns: SavedSimulationRun[] = [],
  fallbackDefaults?: SimulationParameters
): SimulationParameters {
  const baseDefaults: SimulationParameters = fallbackDefaults || {
    capitalAllocation: 3500000,
    budget: 3500000,
    annualGrowthRate: 28,
    cac: 1280,
    conversionRate: 3.8,
    baseRevenue: 360000,
    opex: 95000,
    marketSize: 42000000,
    interestRate: 8.5,
    hiringCosts: 180000,
    projectDurationMonths: 24,
    scenarioWeight: 1.0,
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
  };

  if (!decision) return { ...baseDefaults };

  const matchingRun = savedRuns.find((r) => r.decisionId === decision.id && r.params);
  if (matchingRun?.params) {
    return {
      ...baseDefaults,
      ...matchingRun.params,
      distributions: matchingRun.distributions || matchingRun.params.distributions || baseDefaults.distributions,
      correlations: matchingRun.correlations || matchingRun.params.correlations || baseDefaults.correlations,
    };
  }

  const cap = Math.max(100_000, Number(decision.capitalAllocation || 1_000_000));
  const budget = Math.max(cap, Number(decision.budget || cap));
  const horizon = Math.max(6, Math.min(72, Number(decision.timeHorizonMonths || 24)));
  const ind = `${decision.industry || ''} ${decision.title || ''}`.toLowerCase();

  const isHardwareOrEnergy = /(energy|battery|grid|manufactur|fleet|logistics|infra|gpu|hardware|solar|industrial)/.test(ind);
  const isHealthcare = /(health|bio|clinical|pharma|medical|lab|diagnost)/.test(ind);
  const grossMarginPct = isHardwareOrEnergy ? 46 : isHealthcare ? 64 : 74;
  const monthlyChurnPct = isHardwareOrEnergy ? 1.2 : isHealthcare ? 1.6 : 2.4;

  const riskGrowthBoost =
    decision.riskTolerance === 'aggressive'
      ? 36
      : decision.riskTolerance === 'calculated'
      ? 28
      : decision.riskTolerance === 'moderate'
      ? 21
      : 15;

  const baseRevenue = Math.round(cap * (isHardwareOrEnergy ? 0.085 : 0.105));
  const opex = Math.round(cap * 0.026);
  const hiringCosts = Math.round(cap * 0.045);
  const seedHash = decision.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9000, 101);

  return {
    ...baseDefaults,
    capitalAllocation: cap,
    budget,
    annualGrowthRate: riskGrowthBoost,
    cac: isHardwareOrEnergy ? 4200 : isHealthcare ? 2800 : 1350,
    conversionRate: isHardwareOrEnergy ? 4.4 : isHealthcare ? 3.2 : 4.0,
    baseRevenue,
    opex,
    marketSize: Math.round(cap * 14),
    interestRate: decision.riskTolerance === 'conservative' ? 10 : 8.5,
    hiringCosts,
    projectDurationMonths: horizon,
    grossMarginPct,
    monthlyChurnPct,
    seed: Math.max(11, seedHash),
  };
}

