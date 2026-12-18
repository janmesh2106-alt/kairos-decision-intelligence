import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNPV,
  approximateIRR,
  generateMonthlyTrajectory,
  runMonteCarloSimulation,
  runScenarioAnalysis,
  calculateSensitivity,
  compareScenarioRuns,
  createPseudoRandom,
  choleskyDecompose3x3,
  mapStandardNormalToMultiplier,
  DEFAULT_DISCRETE_BUCKETS,
} from './simulationEngine.ts';
import {
  getDefaultDependencyNetwork,
  propagateVariableChange,
  propagateMultiVariableChanges,
  detectCircularDependencies,
  exportNetworkToScenarioBridge,
} from './dependencyEngine.ts';

const SAMPLE_PARAMS = {
  capitalAllocation: 500000,
  budget: 500000,
  annualGrowthRate: 24,
  cac: 1200,
  conversionRate: 3.5,
  baseRevenue: 110000,
  opex: 75000,
  marketSize: 50000000,
  interestRate: 8,
  hiringCosts: 60000,
  projectDurationMonths: 24,
  scenarioWeight: 1,
};

test('simulationEngine: seeded pseudorandom produces deterministic stream', () => {
  const rand1 = createPseudoRandom(42);
  const stream1 = [rand1(), rand1(), rand1()];

  const rand2 = createPseudoRandom(42);
  const stream2 = [rand2(), rand2(), rand2()];

  assert.deepEqual(stream1, stream2);
  assert.equal(stream1[0] > 0 && stream1[0] < 1, true);
});

test('simulationEngine: calculateNPV and approximateIRR handle standard and negative cashflows', () => {
  const initialOutlay = 100000;
  const cashflows = Array(12).fill(10000);
  const npvLowRate = calculateNPV(initialOutlay, cashflows, 5);
  const npvHighRate = calculateNPV(initialOutlay, cashflows, 15);
  const irr = approximateIRR(initialOutlay, cashflows);

  assert.equal(npvLowRate > npvHighRate, true);
  assert.equal(irr > 10, true);

  const losingScenario = runScenarioAnalysis(
    {
      ...SAMPLE_PARAMS,
      baseRevenue: 15000,
      annualGrowthRate: 0,
      opex: 95000,
      capitalAllocation: 1200000,
    },
    'Base Case'
  );
  assert.equal(losingScenario.breakEvenMonth, -1);
  assert.equal(losingScenario.expectedNPV < 0, true);
});

test('simulationEngine: Cholesky 3x3 decomposition validates PSD, rejects invalid matrix, and emits fallback caveat', () => {
  const valid = choleskyDecompose3x3({ growthCac: 0.4, growthOpex: 0.3, cacOpex: 0.2 });
  assert.equal(valid.valid, true);
  assert.equal(Math.abs(valid.matrix[1][0] - 0.4) < 1e-6, true);

  const invalid = choleskyDecompose3x3({ growthCac: 0.9, growthOpex: 0.9, cacOpex: -0.9 });
  assert.equal(invalid.valid, false);

  const fallbackScenario = runScenarioAnalysis(
    {
      ...SAMPLE_PARAMS,
      correlations: { growthCac: 0.9, growthOpex: 0.9, cacOpex: -0.9 },
    },
    'Base Case'
  );
  assert.equal(fallbackScenario.convergence?.correlationMatrixValid, false);
  assert.equal(
    (fallbackScenario.modelCaveats || []).some((c) => /Cholesky|identity/i.test(c)),
    true
  );
});

test('simulationEngine: distribution samplers including discrete empirical buckets stay bounded', () => {
  for (const dist of ['normal', 'lognormal', 'uniform', 'triangular', 'discrete'] as const) {
    const val = mapStandardNormalToMultiplier(1.2, 0.2, dist, 0.3, 2.5);
    assert.equal(val >= 0.3 && val <= 2.5, true);
  }
  const lowBucket = mapStandardNormalToMultiplier(-2.5, 0.2, 'discrete', 0.25, 3.0, DEFAULT_DISCRETE_BUCKETS);
  const highBucket = mapStandardNormalToMultiplier(2.5, 0.2, 'discrete', 0.25, 3.0, DEFAULT_DISCRETE_BUCKETS);
  assert.equal(lowBucket, DEFAULT_DISCRETE_BUCKETS[0].multiplier);
  assert.equal(highBucket, DEFAULT_DISCRETE_BUCKETS[2].multiplier);
});

test('simulationEngine: FCF modeling reacts accurately to taxRatePct, workingCapitalPct, debtFinancing, CAC, and conversion', () => {
  const baseline = runScenarioAnalysis(
    { ...SAMPLE_PARAMS, taxRatePct: 21, workingCapitalPct: 8, debtFinancing: 0, seed: 555 },
    'Base Case'
  );
  const higherTaxAndWc = runScenarioAnalysis(
    { ...SAMPLE_PARAMS, taxRatePct: 35, workingCapitalPct: 20, debtFinancing: 0, seed: 555 },
    'Base Case'
  );
  assert.equal(higherTaxAndWc.fcfYear1! < baseline.fcfYear1!, true);
  assert.equal(higherTaxAndWc.expectedNPV < baseline.expectedNPV, true);

  const leveraged = runScenarioAnalysis(
    { ...SAMPLE_PARAMS, debtFinancing: 200000, debtInterestRatePct: 7.5, seed: 555 },
    'Base Case'
  );
  assert.equal(leveraged.monthlyTrajectory[0].debtService! > 0, true);
  assert.equal(leveraged.monthlyTrajectory[0].taxExpense! >= 0, true);

  const higherCacLowerCr = runScenarioAnalysis(
    { ...SAMPLE_PARAMS, cac: 2400, conversionRate: 1.5, opex: 95000, seed: 555 },
    'Base Case'
  );
  assert.equal(higherCacLowerCr.expectedNPV < baseline.expectedNPV, true);
});

test('simulationEngine: identical seeds produce bit-exact Monte Carlo runs and global variance drivers', () => {
  const paramsWithDist = {
    ...SAMPLE_PARAMS,
    correlations: { growthCac: 0.3, growthOpex: 0.4, cacOpex: 0.2 },
    distributions: { growth: 'normal' as const, cac: 'lognormal' as const, opex: 'discrete' as const },
  };
  const mcA = runMonteCarloSimulation(paramsWithDist, 600, 777);
  const mcB = runMonteCarloSimulation(paramsWithDist, 600, 777);

  assert.deepEqual(mcA.npvRuns, mcB.npvRuns);
  assert.equal(mcA.p10 <= mcA.p50 && mcA.p50 <= mcA.p90, true);
  assert.equal(mcA.convergence.iterations, 600);
  assert.equal(mcA.convergence.seed, 777);
  assert.equal(mcA.convergence.correlationMatrixValid, true);
  assert.equal(mcA.globalSensitivityDrivers.length, 3);
  assert.equal(
    mcA.globalSensitivityDrivers.every((d) => d.mode === 'global' && typeof d.varianceContributionPct === 'number'),
    true
  );

  const localSens = calculateSensitivity(SAMPLE_PARAMS);
  assert.equal(localSens.length, 6);
  assert.equal(localSens.every((d) => d.mode === 'local'), true);
});

test('simulationEngine: compareScenarioRuns preserves Bull > Base > Bear >= Stress NPV ordering', () => {
  const matrix = compareScenarioRuns(SAMPLE_PARAMS, 300);
  assert.equal(matrix.length, 4);
  const byName = Object.fromEntries(matrix.map((m) => [m.scenarioName, m]));
  assert.equal(byName['Bull Case'].expectedNPV > byName['Base Case'].expectedNPV, true);
  assert.equal(byName['Base Case'].expectedNPV > byName['Bear Case'].expectedNPV, true);
  assert.equal(byName['Bear Case'].expectedNPV >= byName['Stress Test'].expectedNPV, true);
});

test('dependencyEngine: default network has zero circular dependencies and validates invalid references', () => {
  const network = getDefaultDependencyNetwork();
  const report = detectCircularDependencies(network);
  assert.equal(report.hasCycles, false);
  assert.equal(report.invalidReferences.length, 0);
  assert.equal(report.disconnectedNodes.length, 0);

  const broken = getDefaultDependencyNetwork();
  broken.cac.downstreamIds.push('non_existent_node');
  const brokenReport = detectCircularDependencies(broken);
  assert.equal(brokenReport.invalidReferences.length, 1);
  assert.throws(() => propagateVariableChange(broken, 'cac', 1500), /Invalid dependency reference/);
});

test('dependencyEngine: detects circular dependency cycles accurately', () => {
  const network = getDefaultDependencyNetwork();
  network.expansion_feasibility.downstreamIds.push('cac');
  const report = detectCircularDependencies(network);
  assert.equal(report.hasCycles, true);
  assert.equal(report.cycles.length >= 1, true);
  assert.throws(() => propagateVariableChange(network, 'cac', 1500), /Circular dependency detected/);
});

test('dependencyEngine: multi-variable shock, edge weights, and scenario bridge transform parameters accurately', () => {
  const network = getDefaultDependencyNetwork();
  const halfWeightNet = getDefaultDependencyNetwork();
  halfWeightNet.cac.edgeWeights = { marketing_exp: 0.5 };

  const fullShock = propagateMultiVariableChanges(network, { cac: 2400, conversion_rate: 2.2 });
  const attenuatedShock = propagateMultiVariableChanges(halfWeightNet, { cac: 2400, conversion_rate: 2.2 });

  assert.equal(fullShock.updatedNetwork.cac.currentValue, 2400);
  assert.equal(fullShock.updatedNetwork.conversion_rate.currentValue, 2.2);
  assert.equal(attenuatedShock.updatedNetwork.marketing_exp.currentValue < fullShock.updatedNetwork.marketing_exp.currentValue, true);
  assert.equal(Object.keys(fullShock.alert.appliedChanges || {}).length, 2);
  assert.equal((fullShock.alert.nodeInspections || []).length >= 8, true);

  const bridged = exportNetworkToScenarioBridge(fullShock.updatedNetwork, SAMPLE_PARAMS);
  assert.equal(bridged.cac, 2400);
  assert.equal(bridged.conversionRate, 2.2);
  assert.equal(bridged.opex > SAMPLE_PARAMS.opex, true);
});

test('simulationEngine: generateMonthlyTrajectory respects duration bounds and zero growth', () => {
  const trajectory = generateMonthlyTrajectory(SAMPLE_PARAMS);
  assert.equal(trajectory.length, 24);
  assert.equal(trajectory[23].revenue > trajectory[0].revenue, true);

  const flatTraj = generateMonthlyTrajectory({ ...SAMPLE_PARAMS, annualGrowthRate: 0, projectDurationMonths: 12 });
  assert.equal(flatTraj.length, 12);
  assert.equal(flatTraj[11].revenue, SAMPLE_PARAMS.baseRevenue);
});

