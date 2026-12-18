/**
 * KAIROS v1.0 // Decision Dependency Engine View
 * Topological variable propagation (single & multi-variable shocks), edge sensitivity weights,
 * inspectable propagation paths, circular/reference guard, and live Simulation Chamber bridge preview
 */

import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  Sliders,
  RotateCcw,
  CheckCircle2,
  Cpu,
  GitBranch,
  Activity,
} from 'lucide-react';
import type {
  CircularDependencyReport,
  Decision,
  DependencyImpactAlert,
  DependencyNodeInspection,
  DependencyVariable,
  SimulationParameters,
} from '../../types/kairos';
import {
  detectCircularDependencies,
  exportNetworkToScenarioBridge,
  getDefaultDependencyNetwork,
  propagateMultiVariableChanges,
  propagateVariableChange,
} from '../../utils/dependencyEngine';
import { deriveSimulationParamsForDecision, runScenarioAnalysis } from '../../utils/simulationEngine';
import { INITIAL_SIM_PARAMS } from '../../data/seedData';
import { KairosAPI } from '../../services/api';

interface DependencyEngineViewProps {
  decision?: Decision | null;
  initialNetwork?: Record<string, DependencyVariable>;
  initialImpactLog?: DependencyImpactAlert[];
  initialIntegrity?: CircularDependencyReport;
  isAuthenticated: boolean;
  onExportToSimulation: (params: SimulationParameters) => void;
}

const PRIMARY_UPSTREAM_IDS = ['cac', 'conversion_rate', 'hiring_burn'] as const;

export const DependencyEngineView: React.FC<DependencyEngineViewProps> = ({
  decision = null,
  initialNetwork,
  initialImpactLog = [],
  initialIntegrity,
  isAuthenticated,
  onExportToSimulation,
}) => {
  const [network, setNetwork] = useState<Record<string, DependencyVariable>>(
    initialNetwork || getDefaultDependencyNetwork()
  );
  const [shockMode, setShockMode] = useState<'single' | 'multi'>('single');
  const [selectedVarId, setSelectedVarId] = useState<string>('cac');
  const [inspectedNodeId, setInspectedNodeId] = useState<string>('expansion_feasibility');
  const [lastAlert, setLastAlert] = useState<DependencyImpactAlert | null>(initialImpactLog[0] || null);
  const [integrity, setIntegrity] = useState<CircularDependencyReport>(
    initialIntegrity || detectCircularDependencies(initialNetwork || getDefaultDependencyNetwork())
  );

  useEffect(() => {
    if (initialNetwork) {
      setNetwork(initialNetwork);
      setIntegrity(initialIntegrity || detectCircularDependencies(initialNetwork));
    }
    if (initialImpactLog.length > 0) {
      setLastAlert(initialImpactLog[0]);
    }
  }, [initialNetwork, initialImpactLog, initialIntegrity]);

  const selectedVar = network[selectedVarId] || network.cac;
  const decisionSimDefaults = useMemo(
    () => deriveSimulationParamsForDecision(decision, [], INITIAL_SIM_PARAMS),
    [decision]
  );

  const baselineSim = useMemo(
    () => runScenarioAnalysis({ ...decisionSimDefaults, iterations: 400 }, 'Base Case', { includeScenarioComparison: false }),
    [decisionSimDefaults]
  );
  const shockedSim = useMemo(() => {
    const bridged = exportNetworkToScenarioBridge(network, { ...decisionSimDefaults, iterations: 400 });
    return runScenarioAnalysis(bridged, 'Base Case', { includeScenarioComparison: false });
  }, [network, decisionSimDefaults]);

  const applyMultiChanges = (
    changes: Record<string, number>,
    nextEdgeWeights?: Record<string, Record<string, number>>,
    workingNetwork = network
  ) => {
    const cloned = JSON.parse(JSON.stringify(workingNetwork)) as Record<string, DependencyVariable>;
    if (nextEdgeWeights) {
      for (const [srcId, targets] of Object.entries(nextEdgeWeights)) {
        if (cloned[srcId]) {
          cloned[srcId].edgeWeights = { ...(cloned[srcId].edgeWeights || {}), ...targets };
        }
      }
    }
    const { updatedNetwork, alert } = propagateMultiVariableChanges(cloned, changes);
    setNetwork(updatedNetwork);
    setLastAlert(alert);
    setIntegrity(detectCircularDependencies(updatedNetwork));
    if (isAuthenticated) {
      KairosAPI.propagateMultiDependencies(changes, nextEdgeWeights).catch(() => {});
    }
  };

  const handleSliderChange = (newVal: number) => {
    const { updatedNetwork, alert } = propagateVariableChange(network, selectedVarId, newVal);
    setNetwork(updatedNetwork);
    setLastAlert(alert);
    setIntegrity(detectCircularDependencies(updatedNetwork));
    if (isAuthenticated) {
      KairosAPI.propagateDependency(selectedVarId, newVal).catch(() => {});
    }
  };

  const handleMultiSliderChange = (varId: string, newVal: number) => {
    const changes: Record<string, number> = {};
    for (const id of PRIMARY_UPSTREAM_IDS) {
      changes[id] = id === varId ? newVal : network[id]?.currentValue ?? 0;
    }
    applyMultiChanges(changes);
  };

  const handleEdgeWeightChange = (fromId: string, toId: string, weight: number) => {
    const nextEdgeWeights = { [fromId]: { [toId]: weight } };
    const changes: Record<string, number> = {
      cac: network.cac?.currentValue ?? 1200,
      conversion_rate: network.conversion_rate?.currentValue ?? 3.8,
      hiring_burn: network.hiring_burn?.currentValue ?? 280000,
    };
    applyMultiChanges(changes, nextEdgeWeights);
  };

  const handleReset = async () => {
    const fresh = getDefaultDependencyNetwork();
    setNetwork(fresh);
    setLastAlert(null);
    setIntegrity(detectCircularDependencies(fresh));
    if (isAuthenticated) {
      await KairosAPI.resetDependencies().catch(() => {});
    }
  };

  const handleBridgeToSimulation = () => {
    const bridged = exportNetworkToScenarioBridge(network, decisionSimDefaults);
    onExportToSimulation({
      ...decisionSimDefaults,
      ...bridged,
    });
  };

  const inspectedDetail: DependencyNodeInspection | null = useMemo(() => {
    const fromAlert = lastAlert?.nodeInspections?.find((n) => n.id === inspectedNodeId);
    if (fromAlert) return fromAlert;
    const node = network[inspectedNodeId];
    if (!node) return null;
    const deltaPct =
      node.defaultValue !== 0
        ? Math.round(((node.currentValue - node.defaultValue) / Math.abs(node.defaultValue)) * 1000) / 10
        : 0;
    const upstreamNames = node.upstreamIds.map((uid) => network[uid]?.name || uid);
    return {
      id: node.id,
      name: node.name,
      unit: node.unit,
      originalValue: node.defaultValue,
      modifiedValue: node.currentValue,
      deltaPct,
      upstreamCause: upstreamNames.length > 0 ? upstreamNames.join(' + ') : 'Primary Input',
      propagationPath: [...upstreamNames, node.name],
      formulaSummary: node.formulaSummary,
      downstreamEffects: node.downstreamIds.map((did) => network[did]?.name || did),
      status: node.status,
    };
  }, [lastAlert, inspectedNodeId, network]);

  const npvDelta = shockedSim.expectedNPV - baselineSim.expectedNPV;

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-xs font-bold text-[#c0a477] bg-[#c0a477]/15 px-2 py-0.5 rounded border border-[#c0a477]/30">
              DECISION DEPENDENCY ENGINE
            </span>
            <span
              className={`mono text-xs px-2 py-0.5 rounded border ${
                integrity.hasCycles || integrity.invalidReferences.length > 0
                  ? 'bg-[#c85a5a]/15 border-[#c85a5a]/40 text-[#c85a5a]'
                  : 'bg-[#667f72]/15 border-[#667f72]/40 text-[#667f72]'
              }`}
            >
              {integrity.hasCycles
                ? 'CYCLE DETECTED'
                : integrity.invalidReferences.length > 0
                ? `${integrity.invalidReferences.length} INVALID REF(S)`
                : `DAG VERIFIED (0 CYCLES • ${integrity.disconnectedNodes.length} ISOLATED)`}
            </span>
          </div>
          <h1 className="text-xl font-bold text-[#e7e2d9] tracking-tight">
            Topological Sensitivity Cascades & Simulation Bridge
          </h1>
          <p className="text-xs text-[#777e80] max-w-3xl leading-relaxed">
            Shift single or simultaneous upstream levers, tune edge propagation weights, inspect exact causal paths, and preview downstream Monte Carlo NPV/IRR impact.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleBridgeToSimulation}
            className="px-4 py-2 rounded bg-[#c0a477] hover:bg-[#d6be99] text-[#111315] font-semibold text-xs flex items-center space-x-1.5"
          >
            <Cpu className="w-4 h-4" />
            <span>Export Shock to Simulation</span>
          </button>

          <button
            onClick={handleReset}
            className="px-3.5 py-2 rounded bg-[#111315] hover:bg-[#292d30] border border-[#e7e2d9]/10 text-xs mono text-[#777e80] hover:text-[#c0a477] flex items-center space-x-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Live Simulation Bridge Impact Preview Strip */}
      <div className="p-4 rounded bg-[#202326] border border-[#c0a477]/25 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div>
          <div className="mono text-[10px] text-[#777e80] uppercase flex items-center space-x-1">
            <Activity className="w-3 h-3 text-[#c0a477]" />
            <span>Bridged Expected NPV</span>
          </div>
          <div className={`mono text-base font-bold mt-0.5 ${shockedSim.expectedNPV >= 0 ? 'text-[#667f72]' : 'text-[#c85a5a]'}`}>
            ${(shockedSim.expectedNPV / 1_000_000).toFixed(2)}M
          </div>
          <div className="mono text-[10px] text-[#777e80]">
            Delta vs base: {npvDelta >= 0 ? '+' : '-'}${(Math.abs(npvDelta) / 1_000_000).toFixed(2)}M
          </div>
        </div>
        <div>
          <div className="mono text-[10px] text-[#777e80] uppercase">Bridged IRR</div>
          <div className="mono text-base font-bold text-[#c0a477] mt-0.5">
            {shockedSim.expectedIRR > -90 ? `${shockedSim.expectedIRR}%` : 'Sub-zero'}
          </div>
          <div className="mono text-[10px] text-[#777e80]">Baseline: {baselineSim.expectedIRR}%</div>
        </div>
        <div>
          <div className="mono text-[10px] text-[#777e80] uppercase">Bridged Break-Even</div>
          <div className="mono text-base font-bold text-[#e7e2d9] mt-0.5">
            {shockedSim.breakEvenMonth > 0 ? `Month ${shockedSim.breakEvenMonth}` : 'Beyond Horizon'}
          </div>
          <div className="mono text-[10px] text-[#777e80]">
            Baseline: {baselineSim.breakEvenMonth > 0 ? `Month ${baselineSim.breakEvenMonth}` : 'Beyond'}
          </div>
        </div>
        <div>
          <div className="mono text-[10px] text-[#777e80] uppercase">Profitability Odds</div>
          <div className="mono text-base font-bold text-[#667f72] mt-0.5">{shockedSim.probabilityOfProfitability}%</div>
          <div className="mono text-[10px] text-[#777e80]">Baseline: {baselineSim.probabilityOfProfitability}%</div>
        </div>
      </div>

      {/* Alert Banner */}
      {lastAlert && (
        <div
          className={`p-4 rounded border flex items-start space-x-3 transition-all ${
            lastAlert.level === 'critical'
              ? 'bg-[#c85a5a]/15 border-[#c85a5a] text-[#e7e2d9]'
              : lastAlert.level === 'warning'
              ? 'bg-[#c0a477]/15 border-[#c0a477] text-[#e7e2d9]'
              : 'bg-[#667f72]/15 border-[#667f72] text-[#e7e2d9]'
          }`}
        >
          {lastAlert.level === 'critical' ? (
            <ShieldAlert className="w-5 h-5 text-[#c85a5a] shrink-0 mt-0.5" />
          ) : lastAlert.level === 'warning' ? (
            <AlertTriangle className="w-5 h-5 text-[#c0a477] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-[#667f72] shrink-0 mt-0.5" />
          )}

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span>
                {lastAlert.variableName} ({lastAlert.percentChange > 0 ? `+${lastAlert.percentChange}%` : `${lastAlert.percentChange}%`})
              </span>
              <span className="mono uppercase text-[10px] px-1.5 py-0.5 rounded bg-[#111315]">
                THREAT LEVEL: {lastAlert.recommendationThreatLevel}
              </span>
              <span className="mono text-[10px] text-[#777e80]">
                {lastAlert.affectedDownstreamCount} node(s) impacted
              </span>
            </div>
            <p className="text-xs leading-relaxed opacity-90">{lastAlert.impactSummary}</p>

            {lastAlert.invalidatedAssumptions.length > 0 && (
              <ul className="pt-1 space-y-0.5 text-xs text-[#c85a5a]">
                {lastAlert.invalidatedAssumptions.map((assump: string, i: number) => (
                  <li key={i}>• {assump}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#e7e2d9]/10">
            <div className="flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-[#c0a477]" />
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">UPSTREAM LEVERS</h3>
            </div>
            <div className="flex items-center space-x-1 mono text-[10px]">
              <button
                type="button"
                onClick={() => setShockMode('single')}
                className={`px-2 py-0.5 rounded border ${
                  shockMode === 'single'
                    ? 'bg-[#c0a477] text-[#111315] border-[#c0a477] font-bold'
                    : 'bg-[#111315] text-[#777e80] border-[#e7e2d9]/10'
                }`}
              >
                Single
              </button>
              <button
                type="button"
                onClick={() => setShockMode('multi')}
                className={`px-2 py-0.5 rounded border ${
                  shockMode === 'multi'
                    ? 'bg-[#c0a477] text-[#111315] border-[#c0a477] font-bold'
                    : 'bg-[#111315] text-[#777e80] border-[#e7e2d9]/10'
                }`}
              >
                Multi-Shock
              </button>
            </div>
          </div>

          {shockMode === 'single' ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-[#777e80] mono uppercase">Variable</label>
                <select
                  value={selectedVarId}
                  onChange={(e) => setSelectedVarId(e.target.value)}
                  className="w-full bg-[#111315] border border-[#e7e2d9]/15 rounded px-3 py-2 text-xs text-[#e7e2d9] focus:outline-none focus:border-[#c0a477]"
                >
                  <option value="cac">Customer Acquisition Cost (CAC)</option>
                  <option value="conversion_rate">Lead-to-Close Conversion Rate (%)</option>
                  <option value="hiring_burn">Headcount Payroll Burn ($/mo)</option>
                </select>
              </div>

              <div className="p-4 rounded bg-[#111315] border border-[#e7e2d9]/5 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold text-[#e7e2d9]">{selectedVar.name}</span>
                  <span className="text-lg font-bold mono text-[#c0a477]">
                    {selectedVar.currentValue.toLocaleString()} {selectedVar.unit}
                  </span>
                </div>

                <input
                  type="range"
                  min={selectedVar.min}
                  max={selectedVar.max}
                  step={selectedVar.step}
                  value={selectedVar.currentValue}
                  onChange={(e) => handleSliderChange(Number(e.target.value))}
                  className="w-full accent-[#c0a477] cursor-pointer"
                />

                <div className="flex justify-between text-[10px] mono text-[#777e80]">
                  <span>Min: {selectedVar.min}</span>
                  <span>Base: {selectedVar.defaultValue}</span>
                  <span>Max: {selectedVar.max}</span>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-[#e7e2d9]/5">
                  <span className="text-[10px] mono text-[#777e80] uppercase">Quick Shock:</span>
                  <button
                    type="button"
                    onClick={() => handleSliderChange(Math.round(selectedVar.defaultValue * 1.25))}
                    className="px-2 py-0.5 rounded bg-[#202326] hover:bg-[#292d30] text-[10px] mono text-[#c0a477] border border-[#e7e2d9]/10"
                  >
                    +25% Shift
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSliderChange(Math.round(selectedVar.defaultValue * 1.75))}
                    className="px-2 py-0.5 rounded bg-[#202326] hover:bg-[#292d30] text-[10px] mono text-[#c85a5a] border border-[#c85a5a]/30"
                  >
                    +75% Severe
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSliderChange(Math.round(selectedVar.defaultValue * 0.75))}
                    className="px-2 py-0.5 rounded bg-[#202326] hover:bg-[#292d30] text-[10px] mono text-[#667f72] border border-[#667f72]/30"
                  >
                    -25% Favorable
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {PRIMARY_UPSTREAM_IDS.map((id) => {
                const node = network[id];
                if (!node) return null;
                return (
                  <div key={id} className="p-3 rounded bg-[#111315] border border-[#e7e2d9]/10 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#e7e2d9]">{node.name}</span>
                      <span className="mono text-[#c0a477] font-semibold">
                        {node.currentValue.toLocaleString()} {node.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={node.min}
                      max={node.max}
                      step={node.step}
                      value={node.currentValue}
                      onChange={(e) => handleMultiSliderChange(id, Number(e.target.value))}
                      className="w-full accent-[#c0a477]"
                    />
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  applyMultiChanges({
                    cac: Math.round((network.cac?.defaultValue ?? 1200) * 1.45),
                    conversion_rate: Math.round((network.conversion_rate?.defaultValue ?? 3.8) * 0.78 * 10) / 10,
                    hiring_burn: Math.round((network.hiring_burn?.defaultValue ?? 280000) * 1.2),
                  })
                }
                className="w-full py-2 rounded bg-[#c85a5a]/20 hover:bg-[#c85a5a]/30 border border-[#c85a5a]/40 text-xs mono text-[#c85a5a] font-semibold"
              >
                Simulate Combined Stagflation Stress
              </button>
            </div>
          )}

          {/* Edge Propagation Weights */}
          <div className="pt-3 border-t border-[#e7e2d9]/10 space-y-2.5 text-xs">
            <div className="mono text-[10px] uppercase text-[#c0a477] flex items-center space-x-1">
              <GitBranch className="w-3.5 h-3.5" />
              <span>Edge Sensitivity Weights</span>
            </div>
            {[
              { from: 'cac', to: 'marketing_exp', label: 'CAC → Mkt Spend' },
              { from: 'conversion_rate', to: 'revenue_run_rate', label: 'Conv → Revenue' },
              { from: 'hiring_burn', to: 'operating_expenses', label: 'Hiring → OpEx' },
            ].map((edge) => {
              const w = network[edge.from]?.edgeWeights?.[edge.to] ?? 1.0;
              return (
                <div key={`${edge.from}-${edge.to}`}>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#777e80]">{edge.label}</span>
                    <span className="mono text-[#e7e2d9]">{w.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.1}
                    value={w}
                    onChange={(e) => handleEdgeWeightChange(edge.from, edge.to, Number(e.target.value))}
                    className="w-full accent-[#c0a477]"
                  />
                </div>
              );
            })}
          </div>

          <div className="text-[11px] text-[#777e80] leading-snug pt-2 border-t border-[#e7e2d9]/10">
            <span className="mono uppercase font-semibold text-[#c0a477] block mb-0.5">Active Formula:</span>
            {selectedVar.formulaSummary}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded bg-[#202326] border border-[#e7e2d9]/10 space-y-4">
            <div className="pb-3 border-b border-[#e7e2d9]/10 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#e7e2d9]">
                  DOWNSTREAM CASCADE & BASELINE DELTA
                </h3>
                <p className="text-[11px] text-[#777e80]">
                  Click any node to inspect upstream cause, propagation path, and downstream effects.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.values(network)
                .filter((v) => shockMode === 'multi' || v.id !== selectedVarId)
                .map((v) => {
                  const deltaPct =
                    v.defaultValue !== 0
                      ? Math.round(((v.currentValue - v.defaultValue) / Math.abs(v.defaultValue)) * 1000) / 10
                      : 0;
                  const isInspected = inspectedNodeId === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => setInspectedNodeId(v.id)}
                      className={`p-3.5 rounded border cursor-pointer transition-all ${
                        v.status === 'critical'
                          ? 'bg-[#c85a5a]/10 border-[#c85a5a]'
                          : v.status === 'warning'
                          ? 'bg-[#c0a477]/10 border-[#c0a477]'
                          : 'bg-[#111315] border-[#e7e2d9]/10'
                      } ${isInspected ? 'ring-1 ring-[#c0a477]' : ''}`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] mono uppercase text-[#777e80]">{v.code}</span>
                        <span
                          className={`text-[9px] mono uppercase font-bold px-1.5 py-0.5 rounded ${
                            v.status === 'critical'
                              ? 'bg-[#c85a5a] text-[#111315]'
                              : v.status === 'warning'
                              ? 'bg-[#c0a477] text-[#111315]'
                              : 'bg-[#202326] text-[#667f72]'
                          }`}
                        >
                          {v.status}
                        </span>
                      </div>

                      <div className="text-xs font-medium text-[#e7e2d9]">{v.name}</div>
                      <div className="flex items-baseline justify-between mt-1">
                        <div className="text-xl font-bold mono text-[#c0a477]">
                          {v.currentValue.toLocaleString()} {v.unit}
                        </div>
                        {deltaPct !== 0 && (
                          <span className="mono text-[11px] text-[#e7e2d9]">
                            {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs base
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#777e80] mt-1 pt-1 border-t border-[#e7e2d9]/5 truncate">
                        {v.formulaSummary}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Node Propagation Inspector */}
          {inspectedDetail && (
            <div className="p-5 rounded bg-[#202326] border border-[#c0a477]/30 space-y-3 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-[#e7e2d9]/10">
                <span className="mono text-xs uppercase text-[#c0a477] font-bold">
                  NODE INSPECTOR // {inspectedDetail.name}
                </span>
                <span className="mono text-[11px] text-[#e7e2d9]">
                  {inspectedDetail.originalValue.toLocaleString()} → {inspectedDetail.modifiedValue.toLocaleString()}{' '}
                  {inspectedDetail.unit} ({inspectedDetail.deltaPct >= 0 ? `+${inspectedDetail.deltaPct}%` : `${inspectedDetail.deltaPct}%`})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                <div>
                  <span className="mono text-[10px] uppercase text-[#777e80] block">Upstream Cause</span>
                  <span className="text-[#e7e2d9]">{inspectedDetail.upstreamCause}</span>
                </div>
                <div>
                  <span className="mono text-[10px] uppercase text-[#777e80] block">Propagation Path</span>
                  <span className="mono text-[#c0a477]">{inspectedDetail.propagationPath.join(' → ')}</span>
                </div>
                <div>
                  <span className="mono text-[10px] uppercase text-[#777e80] block">Formula</span>
                  <span className="text-[#777e80]">{inspectedDetail.formulaSummary}</span>
                </div>
                <div>
                  <span className="mono text-[10px] uppercase text-[#777e80] block">Downstream Effects</span>
                  <span className="text-[#e7e2d9]">
                    {inspectedDetail.downstreamEffects.length > 0
                      ? inspectedDetail.downstreamEffects.join(', ')
                      : 'Terminal Feasibility Metric'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
