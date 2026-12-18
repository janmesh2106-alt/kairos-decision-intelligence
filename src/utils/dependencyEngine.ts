/**
 * KAIROS v1.0 // Decision Dependency Engine
 * Deterministic dependency graph propagation, cycle detection, delta comparison,
 * and Simulation Chamber scenario bridge.
 */

import {
  CircularDependencyReport,
  DependencyImpactAlert,
  DependencyVariable,
  SimulationParameters,
} from '../types/kairos';

export interface DependencyGraphState {
  variables: Record<string, DependencyVariable>;
  impactLog: DependencyImpactAlert[];
}

export function getDefaultDependencyNetwork(): Record<string, DependencyVariable> {
  return {
    cac: {
      id: 'cac',
      code: 'VAR_CAC',
      name: 'Customer Acquisition Cost',
      currentValue: 1200,
      defaultValue: 1200,
      min: 400,
      max: 3000,
      step: 50,
      unit: 'USD',
      category: 'market',
      upstreamIds: [],
      downstreamIds: ['marketing_exp', 'expansion_feasibility'],
      formulaSummary: 'Direct blended spend per closed contract',
      status: 'optimal',
    },
    conversion_rate: {
      id: 'conversion_rate',
      code: 'VAR_CR',
      name: 'Lead-to-Close Conversion Rate',
      currentValue: 3.8,
      defaultValue: 3.8,
      min: 1.0,
      max: 10.0,
      step: 0.1,
      unit: '%',
      category: 'operational',
      upstreamIds: [],
      downstreamIds: ['marketing_exp', 'revenue_run_rate'],
      formulaSummary: 'Sales pipeline stage progression ratio',
      status: 'optimal',
    },
    marketing_exp: {
      id: 'marketing_exp',
      code: 'VAR_MKT_EXP',
      name: 'Quarterly Marketing Expenditure',
      currentValue: 450000,
      defaultValue: 450000,
      min: 100000,
      max: 1500000,
      step: 10000,
      unit: 'USD',
      category: 'financial',
      upstreamIds: ['cac', 'conversion_rate'],
      downstreamIds: ['operating_expenses'],
      formulaSummary: '(Target Acquires * CAC) / (Conversion Rate / 100)',
      status: 'optimal',
    },
    hiring_burn: {
      id: 'hiring_burn',
      code: 'VAR_HEADCOUNT',
      name: 'Engineering & Sales Headcount Burn',
      currentValue: 280000,
      defaultValue: 280000,
      min: 100000,
      max: 800000,
      step: 10000,
      unit: 'USD/mo',
      category: 'operational',
      upstreamIds: [],
      downstreamIds: ['operating_expenses'],
      formulaSummary: 'Fully loaded payroll & contractor compensation',
      status: 'optimal',
    },
    operating_expenses: {
      id: 'operating_expenses',
      code: 'VAR_OPEX',
      name: 'Total Monthly Operating Expenses',
      currentValue: 430000,
      defaultValue: 430000,
      min: 150000,
      max: 1200000,
      step: 10000,
      unit: 'USD/mo',
      category: 'financial',
      upstreamIds: ['marketing_exp', 'hiring_burn'],
      downstreamIds: ['monthly_net_cashflow'],
      formulaSummary: '(Marketing Exp / 3) + Headcount Burn + G&A',
      status: 'optimal',
    },
    revenue_run_rate: {
      id: 'revenue_run_rate',
      code: 'VAR_ARR',
      name: 'Monthly Revenue Run Rate',
      currentValue: 560000,
      defaultValue: 560000,
      min: 100000,
      max: 2000000,
      step: 20000,
      unit: 'USD/mo',
      category: 'financial',
      upstreamIds: ['conversion_rate'],
      downstreamIds: ['monthly_net_cashflow', 'profitability_margin'],
      formulaSummary: 'Contractual recurring subscription + services billing',
      status: 'optimal',
    },
    monthly_net_cashflow: {
      id: 'monthly_net_cashflow',
      code: 'VAR_NET_CASH',
      name: 'Net Monthly Operating Cash Flow',
      currentValue: 130000,
      defaultValue: 130000,
      min: -500000,
      max: 1000000,
      step: 10000,
      unit: 'USD/mo',
      category: 'financial',
      upstreamIds: ['revenue_run_rate', 'operating_expenses'],
      downstreamIds: ['capital_runway_months', 'profitability_margin'],
      formulaSummary: 'Revenue Run Rate - Operating Expenses',
      status: 'optimal',
    },
    capital_runway_months: {
      id: 'capital_runway_months',
      code: 'VAR_RUNWAY',
      name: 'Remaining Capital Runway',
      currentValue: 24,
      defaultValue: 24,
      min: 2,
      max: 60,
      step: 1,
      unit: 'Months',
      category: 'financial',
      upstreamIds: ['monthly_net_cashflow'],
      downstreamIds: ['expansion_feasibility'],
      formulaSummary: 'Allocated Capital / abs(Net Burn) if burn < 0, else 36+',
      status: 'optimal',
    },
    profitability_margin: {
      id: 'profitability_margin',
      code: 'VAR_EBITDA_MARGIN',
      name: 'Estimated Operating Margin',
      currentValue: 23.2,
      defaultValue: 23.2,
      min: -50.0,
      max: 60.0,
      step: 0.5,
      unit: '%',
      category: 'financial',
      upstreamIds: ['monthly_net_cashflow', 'revenue_run_rate'],
      downstreamIds: ['expansion_feasibility'],
      formulaSummary: '(Net Cash Flow / Revenue Run Rate) * 100',
      status: 'optimal',
    },
    expansion_feasibility: {
      id: 'expansion_feasibility',
      code: 'VAR_EXP_SCORE',
      name: 'Strategic Expansion Feasibility Score',
      currentValue: 88,
      defaultValue: 88,
      min: 0,
      max: 100,
      step: 1,
      unit: '/100',
      category: 'macro',
      upstreamIds: ['profitability_margin', 'capital_runway_months', 'cac'],
      downstreamIds: [],
      formulaSummary: 'Weighted index: 40% Margin + 35% Runway + 25% CAC Efficiency',
      status: 'optimal',
    },
  };
}

/**
 * Validates graph integrity: detects circular dependencies, invalid edges, and disconnected nodes.
 */
export function detectCircularDependencies(
  network: Record<string, DependencyVariable>
): CircularDependencyReport {
  const nodeIds = Object.keys(network);
  const invalidReferences: { nodeId: string; missingRef: string }[] = [];
  const disconnectedNodes: string[] = [];
  const cycles: string[][] = [];

  const color = new Map<string, 'white' | 'gray' | 'black'>();
  nodeIds.forEach((id) => color.set(id, 'white'));

  for (const id of nodeIds) {
    const node = network[id];
    const hasOut = node.downstreamIds.length > 0;
    const hasIn = node.upstreamIds.length > 0;
    if (!hasOut && !hasIn) {
      disconnectedNodes.push(id);
    }
    for (const ref of [...node.downstreamIds, ...node.upstreamIds]) {
      if (!network[ref]) {
        invalidReferences.push({ nodeId: id, missingRef: ref });
      }
    }
  }

  function dfs(currentId: string, stack: string[]) {
    color.set(currentId, 'gray');
    stack.push(currentId);

    const node = network[currentId];
    if (node) {
      for (const nextId of node.downstreamIds) {
        if (!network[nextId]) continue;
        const nextColor = color.get(nextId);
        if (nextColor === 'gray') {
          const cycleStart = stack.indexOf(nextId);
          cycles.push([...stack.slice(cycleStart), nextId]);
        } else if (nextColor === 'white') {
          dfs(nextId, stack);
        }
      }
    }

    stack.pop();
    color.set(currentId, 'black');
  }

  for (const id of nodeIds) {
    if (color.get(id) === 'white') {
      dfs(id, []);
    }
  }

  return {
    hasCycles: cycles.length > 0,
    cycles,
    disconnectedNodes,
    invalidReferences,
  };
}

/**
 * Deterministically recalculates all downstream nodes in topological order
 * when one or multiple upstream variables are modified simultaneously.
 */
export function propagateMultiVariableChanges(
  network: Record<string, DependencyVariable>,
  changes: Record<string, number>
): {
  updatedNetwork: Record<string, DependencyVariable>;
  alert: DependencyImpactAlert;
} {
  const changeEntries = Object.entries(changes);
  if (changeEntries.length === 0) {
    throw new Error('At least one variable change is required for propagation');
  }
  for (const [varId] of changeEntries) {
    if (!network[varId]) {
      throw new Error(`Variable ${varId} not found in dependency network`);
    }
  }

  const cycleCheck = detectCircularDependencies(network);
  if (cycleCheck.hasCycles) {
    throw new Error(
      `Circular dependency detected (${cycleCheck.cycles[0].join(' -> ')}). Resolve cycle before propagation.`
    );
  }
  if (cycleCheck.invalidReferences.length > 0) {
    const first = cycleCheck.invalidReferences[0];
    throw new Error(
      `Invalid dependency reference on "${first.nodeId}": missing target "${first.missingRef}".`
    );
  }

  const updatedNetwork: Record<string, DependencyVariable> = JSON.parse(JSON.stringify(network));
  const originalValues: Record<string, number> = {};
  for (const id of Object.keys(network)) {
    originalValues[id] = network[id].currentValue;
  }

  // Apply all explicit root/parameter shocks first
  for (const [varId, newVal] of changeEntries) {
    const node = updatedNetwork[varId];
    node.currentValue = Math.max(node.min, Math.min(node.max, newVal));
    if (varId === 'cac') {
      node.status = node.currentValue > 2000 ? 'critical' : node.currentValue > 1500 ? 'warning' : 'optimal';
    }
  }

  const visited = new Set<string>();
  const propagationPath: string[] = changeEntries.map(([id]) => updatedNetwork[id].name);
  const getEdgeWeight = (fromId: string, toId: string): number =>
    updatedNetwork[fromId]?.edgeWeights?.[toId] ?? 1.0;

  function recalculateNode(nodeId: string) {
    if (visited.has(nodeId)) return;
    const node = updatedNetwork[nodeId];
    if (!node) return;
    visited.add(nodeId);

    // Respect explicit override if this node itself was directly shocked
    if (changes[nodeId] === undefined) {
      if (nodeId === 'marketing_exp') {
        const cacVal = updatedNetwork.cac.currentValue;
        const crVal = Math.max(0.1, updatedNetwork.conversion_rate.currentValue);
        const cacW = getEdgeWeight('cac', 'marketing_exp');
        const crW = getEdgeWeight('conversion_rate', 'marketing_exp');
        const effectiveCac =
          updatedNetwork.cac.defaultValue + (cacVal - updatedNetwork.cac.defaultValue) * cacW;
        const effectiveCr = Math.max(
          0.1,
          updatedNetwork.conversion_rate.defaultValue + (crVal - updatedNetwork.conversion_rate.defaultValue) * crW
        );
        const targetVolume = 375;
        node.currentValue = Math.round((targetVolume * effectiveCac) / (effectiveCr / 3.8));
        propagationPath.push(node.name);
      } else if (nodeId === 'operating_expenses') {
        const mktVal = updatedNetwork.marketing_exp.currentValue;
        const headBurn = updatedNetwork.hiring_burn.currentValue;
        const mktW = getEdgeWeight('marketing_exp', 'operating_expenses');
        const headW = getEdgeWeight('hiring_burn', 'operating_expenses');
        const effectiveMkt =
          updatedNetwork.marketing_exp.defaultValue + (mktVal - updatedNetwork.marketing_exp.defaultValue) * mktW;
        const effectiveHead =
          updatedNetwork.hiring_burn.defaultValue + (headBurn - updatedNetwork.hiring_burn.defaultValue) * headW;
        const ga = 50000;
        node.currentValue = Math.round(effectiveMkt / 3 + effectiveHead + ga);
        propagationPath.push(node.name);
      } else if (nodeId === 'revenue_run_rate') {
        const crVal = updatedNetwork.conversion_rate.currentValue;
        const crW = getEdgeWeight('conversion_rate', 'revenue_run_rate');
        const effectiveCr = Math.max(
          0.1,
          updatedNetwork.conversion_rate.defaultValue + (crVal - updatedNetwork.conversion_rate.defaultValue) * crW
        );
        const baseRev = 560000;
        node.currentValue = Math.round(baseRev * (effectiveCr / 3.8));
        propagationPath.push(node.name);
      } else if (nodeId === 'monthly_net_cashflow') {
        const rev = updatedNetwork.revenue_run_rate.currentValue;
        const opex = updatedNetwork.operating_expenses.currentValue;
        node.currentValue = Math.round(rev - opex);
        propagationPath.push(node.name);
      } else if (nodeId === 'capital_runway_months') {
        const netCash = updatedNetwork.monthly_net_cashflow.currentValue;
        const totalCashReserve = 3500000;
        if (netCash >= 0) {
          node.currentValue = 36;
        } else {
          node.currentValue = Math.max(1, Math.round(totalCashReserve / Math.abs(netCash)));
        }
        propagationPath.push(node.name);
      } else if (nodeId === 'profitability_margin') {
        const netCash = updatedNetwork.monthly_net_cashflow.currentValue;
        const rev = Math.max(10000, updatedNetwork.revenue_run_rate.currentValue);
        node.currentValue = Math.round((netCash / rev) * 1000) / 10;
        propagationPath.push(node.name);
      } else if (nodeId === 'expansion_feasibility') {
        const margin = updatedNetwork.profitability_margin.currentValue;
        const runway = updatedNetwork.capital_runway_months.currentValue;
        const cacVal = updatedNetwork.cac.currentValue;

        let score = 50;
        score += margin > 0 ? Math.min(25, margin) : Math.max(-35, margin);
        if (runway >= 24) score += 20;
        else if (runway >= 12) score += 5;
        else score -= 30;
        if (cacVal > 1800) score -= Math.min(25, Math.round((cacVal - 1800) / 40));
        else if (cacVal < 1000) score += 10;

        node.currentValue = Math.max(5, Math.min(99, Math.round(score)));
        propagationPath.push(node.name);
      }
    }

    if (nodeId === 'capital_runway_months') {
      node.status = node.currentValue < 9 ? 'critical' : node.currentValue < 14 ? 'warning' : 'optimal';
    } else if (nodeId === 'profitability_margin') {
      node.status = node.currentValue < 0 ? 'critical' : node.currentValue < 12 ? 'warning' : 'optimal';
    } else if (nodeId === 'expansion_feasibility') {
      node.status = node.currentValue < 50 ? 'critical' : node.currentValue < 70 ? 'warning' : 'optimal';
    } else if (nodeId === 'cac') {
      node.status = node.currentValue > 2000 ? 'critical' : node.currentValue > 1500 ? 'warning' : 'optimal';
    }

    for (const childId of node.downstreamIds) {
      recalculateNode(childId);
    }
  }

  // Topological order pass for full network consistency
  const topologicalOrder = [
    'cac',
    'conversion_rate',
    'hiring_burn',
    'marketing_exp',
    'revenue_run_rate',
    'operating_expenses',
    'monthly_net_cashflow',
    'capital_runway_months',
    'profitability_margin',
    'expansion_feasibility',
  ];
  for (const id of topologicalOrder) {
    if (updatedNetwork[id]) {
      recalculateNode(id);
    }
  }

  const [primaryId, primaryVal] = changeEntries[0];
  const primaryNode = network[primaryId];
  const previousValue = primaryNode.currentValue;
  const pctChange = previousValue !== 0 ? ((primaryVal - previousValue) / previousValue) * 100 : 0;

  const invalidatedAssumptions: string[] = [];
  let alertLevel: 'stable' | 'warning' | 'critical' = 'stable';
  let threatLevel: 'low' | 'moderate' | 'high' | 'severe' = 'low';

  const expScore = updatedNetwork.expansion_feasibility.currentValue;
  const runway = updatedNetwork.capital_runway_months.currentValue;
  const margin = updatedNetwork.profitability_margin.currentValue;

  if (Math.abs(pctChange) > 15 || changeEntries.length > 1) {
    alertLevel = 'warning';
    threatLevel = 'moderate';
  }

  if (expScore < 50 || runway < 10 || margin < 0) {
    alertLevel = 'critical';
    threatLevel = 'severe';
    invalidatedAssumptions.push('ASSUMPTION-04: Unit economics remain self-sustaining during expansion rollout');
    invalidatedAssumptions.push('ASSUMPTION-09: No external bridge financing required within 18 months');
  } else if (expScore < 70 || runway < 15) {
    alertLevel = 'warning';
    threatLevel = 'high';
    invalidatedAssumptions.push('ASSUMPTION-04: Blended payback period <= 14 months');
  }

  const nodeInspections = Object.values(updatedNetwork).map((node) => {
    const orig = originalValues[node.id] ?? node.defaultValue;
    const mod = node.currentValue;
    const deltaPct = orig !== 0 ? Math.round(((mod - orig) / Math.abs(orig)) * 1000) / 10 : 0;
    const upstreamNames = node.upstreamIds.map((uid) => updatedNetwork[uid]?.name || uid);
    const downstreamNames = node.downstreamIds.map((did) => updatedNetwork[did]?.name || did);
    return {
      id: node.id,
      name: node.name,
      unit: node.unit,
      originalValue: orig,
      modifiedValue: mod,
      deltaPct,
      upstreamCause: upstreamNames.length > 0 ? upstreamNames.join(' + ') : 'Primary Input Shock',
      propagationPath: [...upstreamNames, node.name],
      formulaSummary: node.formulaSummary,
      downstreamEffects: downstreamNames,
      status: node.status,
    };
  });

  const changedNodesCount = nodeInspections.filter((n) => n.originalValue !== n.modifiedValue).length;
  const shockLabel =
    changeEntries.length === 1
      ? `A ${Math.round(pctChange)}% shift in ${primaryNode.name}`
      : `A combined ${changeEntries.length}-variable shock (${changeEntries.map(([id]) => updatedNetwork[id].name).join(', ')})`;

  const impactSummary =
    threatLevel === 'severe'
      ? `Critical dependency cascade: ${shockLabel} drops Expansion Feasibility to ${expScore}/100 and compresses runway to ${runway} months.`
      : threatLevel === 'high'
      ? `Elevated risk: ${shockLabel} impacts operating margins (${margin}%) across ${changedNodesCount} affected node(s).`
      : `Nominal sensitivity: ${shockLabel} absorbed within modeled tolerance bands. Feasibility remains solid at ${expScore}/100.`;

  const alert: DependencyImpactAlert = {
    variableId: primaryId,
    variableName:
      changeEntries.length === 1
        ? primaryNode.name
        : `${primaryNode.name} + ${changeEntries.length - 1} other(s)`,
    previousValue,
    newValue: primaryVal,
    percentChange: Math.round(pctChange * 10) / 10,
    level: alertLevel,
    affectedDownstreamCount: changedNodesCount,
    invalidatedAssumptions,
    recommendationThreatLevel: threatLevel,
    impactSummary,
    propagationPath: Array.from(new Set(propagationPath)),
    appliedChanges: changes,
    nodeInspections,
  };

  return { updatedNetwork, alert };
}

/**
 * Deterministically recalculates all downstream nodes in topological order
 * when an upstream variable value is modified.
 */
export function propagateVariableChange(
  network: Record<string, DependencyVariable>,
  changedVarId: string,
  newValue: number
): {
  updatedNetwork: Record<string, DependencyVariable>;
  alert: DependencyImpactAlert;
} {
  return propagateMultiVariableChanges(network, { [changedVarId]: newValue });
}

/**
 * Bridge current dependency shock state directly into SimulationParameters
 * for cross-module scenario testing.
 */
export function exportNetworkToScenarioBridge(
  network: Record<string, DependencyVariable>,
  baseParams: SimulationParameters
): SimulationParameters {
  const cac = network.cac?.currentValue ?? baseParams.cac;
  const conversionRate = network.conversion_rate?.currentValue ?? baseParams.conversionRate;
  const opexRatio = network.operating_expenses
    ? network.operating_expenses.currentValue / Math.max(1, network.operating_expenses.defaultValue)
    : 1;
  const revRatio = network.revenue_run_rate
    ? network.revenue_run_rate.currentValue / Math.max(1, network.revenue_run_rate.defaultValue)
    : 1;
  const hiringRatio = network.hiring_burn
    ? network.hiring_burn.currentValue / Math.max(1, network.hiring_burn.defaultValue)
    : 1;

  return {
    ...baseParams,
    cac: Math.round(cac),
    conversionRate: Math.round(conversionRate * 10) / 10,
    opex: Math.round(baseParams.opex * opexRatio),
    baseRevenue: Math.round(baseParams.baseRevenue * revRatio),
    hiringCosts: Math.round(baseParams.hiringCosts * hiringRatio),
  };
}
