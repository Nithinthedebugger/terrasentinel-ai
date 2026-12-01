import React from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { DigitalTwinComparisonChart } from '../components/LightweightCharts';
import { SeverityLabel } from '../components/SeverityBadge';
import {
  buildDigitalTwinComparisonReport,
  triggerBrowserDownload,
} from '../exporters/exportGenerators';
import type { DigitalTwinComparison, DigitalTwinParams, ScenarioDataset } from '../types/domain';

interface DigitalTwinPageProps {
  scenario: ScenarioDataset;
  params: DigitalTwinParams;
  onChangeParams: (next: DigitalTwinParams) => void;
  onResetParams: () => void;
  comparison: DigitalTwinComparison | null;
}

export const DigitalTwinPage: React.FC<DigitalTwinPageProps> = ({
  scenario,
  params,
  onChangeParams,
  onResetParams,
  comparison,
}) => {
  const update = (key: keyof DigitalTwinParams, val: number) => {
    onChangeParams({ ...params, [key]: val });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">
            Disaster Digital Twin · What-If Simulation Lab
          </h1>
          <p className="text-xs text-[#FBBF24] mt-0.5">
            Simplified decision-support simulation for parameter sensitivity exploration — not a validated disaster forecasting model.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onResetParams}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500 text-xs font-medium text-[#F8FAFC]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Baseline</span>
          </button>
          {comparison && (
            <button
              type="button"
              onClick={() =>
                triggerBrowserDownload(
                  buildDigitalTwinComparisonReport(scenario.name, params, comparison),
                  `terrasentinel_digital_twin_${scenario.id}.json`,
                  'application/json'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Simulation Report</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Parameter Sliders */}
      <section
        aria-labelledby="twin-sliders-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <h2 id="twin-sliders-heading" className="text-base font-semibold text-[#F8FAFC]">
          Simulation Parameters
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-severity" className="text-[#CBD5E1]">Disaster Severity Factor</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">{params.severityMultiplier.toFixed(2)}×</span>
            </div>
            <input
              id="twin-severity"
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={params.severityMultiplier}
              onChange={(e) => update('severityMultiplier', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-rescue" className="text-[#CBD5E1]">Available Rescue Teams</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">{params.rescueTeams}</span>
            </div>
            <input
              id="twin-rescue"
              type="range"
              min={0}
              max={15}
              step={1}
              value={params.rescueTeams}
              onChange={(e) => update('rescueTeams', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-ambulances" className="text-[#CBD5E1]">Ambulance Availability</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">{params.ambulances}</span>
            </div>
            <input
              id="twin-ambulances"
              type="range"
              min={0}
              max={15}
              step={1}
              value={params.ambulances}
              onChange={(e) => update('ambulances', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-roads" className="text-[#CBD5E1]">Road Accessibility</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">
                {Math.round(params.roadAccessibilityFactor * 100)}%
              </span>
            </div>
            <input
              id="twin-roads"
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={params.roadAccessibilityFactor}
              onChange={(e) => update('roadAccessibilityFactor', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-vuln" className="text-[#CBD5E1]">Population Vulnerability</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">
                {params.populationVulnerabilityMultiplier.toFixed(2)}×
              </span>
            </div>
            <input
              id="twin-vuln"
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={params.populationVulnerabilityMultiplier}
              onChange={(e) => update('populationVulnerabilityMultiplier', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-shelter" className="text-[#CBD5E1]">Shelter Capacity</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">
                {Math.round(params.shelterCapacityMultiplier * 100)}%
              </span>
            </div>
            <input
              id="twin-shelter"
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={params.shelterCapacityMultiplier}
              onChange={(e) => update('shelterCapacityMultiplier', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <label htmlFor="twin-relief" className="text-[#CBD5E1]">Relief Inventory Scale</label>
              <span className="font-mono tabular-nums text-[#00D9FF]">
                {Math.round(params.reliefInventoryMultiplier * 100)}%
              </span>
            </div>
            <input
              id="twin-relief"
              type="range"
              min={0.2}
              max={2.0}
              step={0.1}
              value={params.reliefInventoryMultiplier}
              onChange={(e) => update('reliefInventoryMultiplier', Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>
        </div>
      </section>

      {comparison && (
        <>
          {/* Baseline vs Simulated Side-by-Side Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section
              aria-labelledby="twin-side-by-side"
              className="lg:col-span-6 bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
            >
              <h2 id="twin-side-by-side" className="text-base font-semibold text-[#F8FAFC]">
                Baseline vs Modified Outcome
              </h2>
              <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#070B14]/70">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#101827] text-[#CBD5E1]">
                      <th scope="col" className="py-2.5 px-3">Metric</th>
                      <th scope="col" className="py-2.5 px-3 text-right">Baseline</th>
                      <th scope="col" className="py-2.5 px-3 text-right">Simulated</th>
                      <th scope="col" className="py-2.5 px-3 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      {
                        label: 'Average Priority Score',
                        base: comparison.baseline.totalPriorityScoreAvg,
                        sim: comparison.simulated.totalPriorityScoreAvg,
                        unit: '',
                      },
                      {
                        label: 'Critical Zones',
                        base: comparison.baseline.criticalZoneCount,
                        sim: comparison.simulated.criticalZoneCount,
                        unit: '',
                      },
                      {
                        label: 'Response Coverage',
                        base: comparison.baseline.coveragePercent,
                        sim: comparison.simulated.coveragePercent,
                        unit: '%',
                      },
                      {
                        label: 'Allocated Primary Units',
                        base: comparison.baseline.allocatedResourcesTotal,
                        sim: comparison.simulated.allocatedResourcesTotal,
                        unit: '',
                      },
                      {
                        label: 'Unmet Need Alerts',
                        base: comparison.baseline.unmetNeedsCount,
                        sim: comparison.simulated.unmetNeedsCount,
                        unit: '',
                      },
                      {
                        label: 'Feasible Zones',
                        base: comparison.baseline.feasibleZonesCount,
                        sim: comparison.simulated.feasibleZonesCount,
                        unit: '',
                      },
                    ].map((row) => {
                      const delta = Number((row.sim - row.base).toFixed(1));
                      return (
                        <tr key={row.label} className="border-b border-slate-800/70">
                          <td className="py-2 px-3 text-[#F8FAFC]">{row.label}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                            {row.base}
                            {row.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#00D9FF] font-semibold">
                            {row.sim}
                            {row.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#F8FAFC]">
                            {delta > 0 ? `+${delta}` : delta}
                            {row.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              aria-labelledby="twin-chart-heading"
              className="lg:col-span-6 bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
            >
              <h2 id="twin-chart-heading" className="text-base font-semibold text-[#F8FAFC]">
                Visual Delta Comparison
              </h2>
              <DigitalTwinComparisonChart comparison={comparison} />
            </section>
          </div>

          {/* Simulated Zone Priorities */}
          <section className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Recalculated Zone Rankings Under Simulated Parameters
            </h2>
            <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#070B14]/70">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#101827] text-[#CBD5E1]">
                    <th scope="col" className="py-2.5 px-3">Rank</th>
                    <th scope="col" className="py-2.5 px-3">Zone</th>
                    <th scope="col" className="py-2.5 px-3">Classification</th>
                    <th scope="col" className="py-2.5 px-3 text-right">Score</th>
                    <th scope="col" className="py-2.5 px-3">Feasibility</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.simulatedZones.map((z) => (
                    <tr key={z.zone_id} className="border-b border-slate-800/70">
                      <td className="py-2 px-3 font-mono text-[#00D9FF]">#{z.priority_rank}</td>
                      <td className="py-2 px-3 text-[#F8FAFC]">{z.zone_name}</td>
                      <td className="py-2 px-3">
                        <SeverityLabel level={z.classification} />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#F8FAFC]">
                        {z.priority_score}
                      </td>
                      <td className="py-2 px-3 text-[#CBD5E1]">{z.operational_feasibility}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
