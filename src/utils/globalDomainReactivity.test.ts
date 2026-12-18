import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { buildDemoSandboxBundle } from '../db/seed.ts';
import { buildStarterGraphForDecision } from '../data/seedData.ts';
import { deriveSimulationParamsForDecision, runScenarioAnalysis } from './simulationEngine.ts';
import type { Decision } from '../types/kairos.ts';

process.env.KAIROS_NO_LISTEN = '1';
const { createKairosApp } = await import('../../server.ts');

function makeCustomDecision(overrides: Partial<Decision> = {}): Decision {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id: 'dec-custom-nordic',
    code: 'DEC-2026-999',
    title: 'Nordic Offshore Wind Turbine Blade Recycling Facility',
    problemStatement: 'Evaluate committing $5.4M to commission a circular composite turbine-blade recycling plant serving North Sea wind operators.',
    organization: 'Nordic Renewables AS',
    industry: 'Clean Energy & Circular Manufacturing',
    geographicScope: 'Northern Europe (Norway, Denmark, UK North Sea)',
    decisionOwner: 'Astrid Lindqvist (COO)',
    strategicObjective: 'Process 18,000 tonnes/yr of decommissioned composite blades at >24% EBITDA margin within 30 months.',
    capitalAllocation: 5400000,
    budget: 5600000,
    timeHorizonMonths: 30,
    riskTolerance: 'moderate',
    constraints: [
      { id: 'c-1', type: 'regulatory', description: 'EU Circular Wind Mandate & Norwegian EPA permit clearance', isHardConstraint: true },
    ],
    objectives: [
      { id: 'o-1', metric: 'Plant EBITDA Margin', targetValue: '> 24% steady state', priority: 'primary' },
    ],
    successCriteria: ['Signed municipal & offshore operator disposal contracts'],
    tags: ['Clean Energy', 'Northern Europe'],
    status: 'draft',
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('Demo Sandbox bundle spans global multi-domain industries with distinct per-decision verdicts', () => {
  const bundle = buildDemoSandboxBundle();
  assert.ok(bundle.decisions.length >= 3);

  const combinedTitlesAndScopes = bundle.decisions
    .map((d) => `${d.title} ${d.organization} ${d.industry} ${d.geographicScope}`)
    .join(' ');
  assert.doesNotMatch(combinedTitlesAndScopes, /Singapore|Tokyo|APAC|Apex Synthetics|Sarah Jenkins/i);

  const verdicts = bundle.decisions.map((d) => bundle.councilRunsByDecision[d.id]?.verdict);
  assert.deepEqual(verdicts, ['Proceed with conditions', 'Proceed', 'Defer pending evidence']);

  // Every decision must have scoped graph nodes and saved simulation runs
  for (const dec of bundle.decisions) {
    const decNodes = bundle.graphEntities.filter((e) => e.decisionId === dec.id);
    assert.ok(decNodes.length >= 3, `Expected scoped graph nodes for ${dec.id}`);
    const decSim = bundle.simulationRuns.find((s) => s.decisionId === dec.id);
    assert.ok(decSim, `Expected simulation run for ${dec.id}`);
  }
});

test('Starter graph and quantitative baseline dynamically adapt to custom decision domain and scale', () => {
  const windDec = makeCustomDecision();
  const saasDec = makeCustomDecision({
    id: 'dec-custom-saas',
    title: 'US Mid-Market FinOps SaaS Expansion',
    industry: 'Enterprise Software & Cloud SaaS',
    geographicScope: 'United States & Canada',
    capitalAllocation: 1200000,
    budget: 1200000,
    timeHorizonMonths: 18,
    riskTolerance: 'aggressive',
  });

  const starterGraph = buildStarterGraphForDecision(windDec);
  assert.equal(starterGraph.entities.length, 5);
  assert.equal(starterGraph.relationships.length, 4);
  assert.ok(starterGraph.entities.every((e) => e.decisionId === windDec.id));

  const windParams = deriveSimulationParamsForDecision(windDec);
  const saasParams = deriveSimulationParamsForDecision(saasDec);
  assert.equal(windParams.capitalAllocation, 5400000);
  assert.equal(windParams.projectDurationMonths, 30);
  assert.equal(saasParams.capitalAllocation, 1200000);
  assert.equal(saasParams.projectDurationMonths, 18);
  assert.notEqual(windParams.grossMarginPct, saasParams.grossMarginPct);
});

test('POST /api/demo/council produces decision-tailored 7-agent verdict with zero DB writes and zero APAC lock-in', async () => {
  let dbCalls = 0;
  const app = createKairosApp({
    checkDbHealth: async () => true,
    repo: new Proxy(
      {},
      {
        get(_target, prop) {
          return async () => {
            dbCalls++;
            throw new Error(`Unexpected DB call during stateless demo council: ${String(prop)}`);
          };
        },
      }
    ) as never,
    generateContentFn: undefined,
  });

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    const customDec = makeCustomDecision();
    const simParams = deriveSimulationParamsForDecision(customDec);
    const simOut = runScenarioAnalysis(simParams, 'Base Case');

    const res = await fetch(`${baseUrl}/api/demo/council`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: customDec,
        evidence: [
          {
            id: 'evi-wind-1',
            title: 'North Sea Decommissioning Tender Forecast',
            epistemicType: 'FACT',
            sourceType: 'market_research',
            sourceDocument: 'WindEurope_Decommissioning_2026.pdf',
            publicationDate: '2026-09-01',
            retrievalDate: '2026-11-01',
            extractedClaim: 'North Sea operators must dispose of 22,000 tonnes/yr of composite turbine blades starting 2027.',
            supportingPassage: 'Verified EU landfill ban mandate.',
            verificationStatus: 'verified',
            confidenceScore: 91,
            reliabilityExplanation: 'Verified regulatory filing.',
            associatedDecisionId: customDec.id,
            relatedEntityIds: [],
          },
        ],
        contradictions: [],
        latestSimulation: {
          id: 'sim-wind-1',
          decisionId: customDec.id,
          scenarioName: 'Base Case',
          seed: 101,
          iterations: 1000,
          modelVersion: 'kairos-quant-v1.1',
          params: simParams,
          output: simOut,
          createdByEmail: 'demo@kairos-sandbox.local',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      }),
    });

    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      decisionId: string;
      verdict: string;
      synthesizedRecommendation: string;
      findings: { agentRole: string; summary: string }[];
    };

    assert.equal(dbCalls, 0);
    assert.equal(json.decisionId, customDec.id);
    assert.equal(json.findings.length, 7);
    const fullText = `${json.synthesizedRecommendation} ${json.findings.map((f) => f.summary).join(' ')}`;
    assert.match(fullText, /Nordic Offshore Wind|Nordic Renewables|Northern Europe/i);
    assert.doesNotMatch(fullText, /Singapore|Tokyo|APAC|Apex Synthetics/i);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
