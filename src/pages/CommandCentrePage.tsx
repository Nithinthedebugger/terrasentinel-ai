import React from 'react';
import { Square } from 'lucide-react';
import { LeafletMapPanel } from '../components/LeafletMapPanel';
import { SeverityDistributionChart } from '../components/LightweightCharts';
import { AgentStatusLabel, SeverityLabel } from '../components/SeverityBadge';
import type {
  AgentTraceEntry,
  AppSectionId,
  OperationMode,
  ScenarioDataset,
  StructuredPipelineOutput,
} from '../types/domain';

interface CommandCentrePageProps {
  scenario: ScenarioDataset;
  mode: OperationMode;
  pipelineOutput: StructuredPipelineOutput | null;
  agentTrace: AgentTraceEntry[];
  isRunning: boolean;
  pipelineError: string | null;
  onRunPipeline: () => void;
  onCancelPipeline: () => void;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  enableOnlineTiles: boolean;
  uploadedGeoPoints: Array<{ id: string; label: string; lat: number; lon: number }>;
  onNavigate: (section: AppSectionId) => void;
}

export const CommandCentrePage: React.FC<CommandCentrePageProps> = ({
  scenario,
  mode,
  pipelineOutput,
  agentTrace,
  isRunning,
  pipelineError,
  onRunPipeline,
  onCancelPipeline,
  selectedDetectionId,
  onSelectDetection,
  enableOnlineTiles,
  uploadedGeoPoints,
  onNavigate,
}) => {
  const detections = pipelineOutput?.detections ?? [];
  const zones = pipelineOutput?.priority_zones ?? [];
  const plan = pipelineOutput?.resource_deployment_plan;
  const benchmark = pipelineOutput?.georeferencing_accuracy;

  const totalObjects = detections.length;
  const peopleCount = detections.filter((d) => d.object_class === 'person').length;
  const vehiclesCount = detections.filter((d) => d.object_class === 'vehicle').length;
  const affectedBuildings = detections.filter(
    (d) =>
      d.object_class === 'building' &&
      (d.damage_severity === 'Minor' ||
        d.damage_severity === 'Major' ||
        d.damage_severity === 'Destroyed')
  ).length;
  const blockedRoads = scenario.roadSegments.filter((r) => r.status === 'blocked').length;
  const criticalZones = zones.filter((z) => z.classification === 'Critical').length;
  const totalAvailableUnits = plan
    ? plan.initial_inventory.rescueTeams +
      plan.initial_inventory.medicalTeams +
      plan.initial_inventory.ambulances +
      plan.initial_inventory.rescueBoats
    : scenario.inventory.rescueTeams +
      scenario.inventory.medicalTeams +
      scenario.inventory.ambulances +
      scenario.inventory.rescueBoats;
  const remainingUnits = plan
    ? plan.remaining_inventory.rescueTeams +
      plan.remaining_inventory.medicalTeams +
      plan.remaining_inventory.ambulances +
      plan.remaining_inventory.rescueBoats
    : totalAvailableUnits;

  const mpeText =
    benchmark && benchmark.meanPositionalErrorMeters !== null
      ? `${benchmark.meanPositionalErrorMeters} m (${benchmark.status.toUpperCase()})`
      : 'Insufficient Data';

  const kpis = [
    { label: 'Total Detected Objects', value: String(totalObjects), detail: `${scenario.code} active feed` },
    { label: 'Detected People', value: String(peopleCount), detail: 'No identity/medical inference' },
    { label: 'Detected Vehicles', value: String(vehiclesCount), detail: 'Stranded & response assets' },
    { label: 'Affected Buildings', value: String(affectedBuildings), detail: 'Minor / Major / Destroyed' },
    { label: 'Blocked Roads', value: String(blockedRoads), detail: `Of ${scenario.roadSegments.length} monitored segments` },
    { label: 'Critical Disaster Zones', value: String(criticalZones), detail: `Out of ${zones.length} ranked zones` },
    {
      label: 'Response Resources',
      value: `${remainingUnits}/${totalAvailableUnits}`,
      detail: `${plan?.utilization_percent ?? 0}% primary unit allocation`,
    },
    {
      label: 'Georeferencing MPE',
      value: mpeText,
      detail: `Target < ${benchmark?.targetAccuracyMeters ?? 10} m (${benchmark?.validCheckpointCount ?? 0} checkpoints)`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Scenario Hero & Provenance Strip */}
      <section
        aria-labelledby="command-centre-title"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#CBD5E1]">
            <span className="font-mono text-[#00D9FF]">{scenario.code}</span>
            <span aria-hidden="true">·</span>
            <span>{scenario.locationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Provenance:{' '}
              <strong className="text-[#F8FAFC] font-medium">
                {pipelineOutput?.data_provenance ??
                  (mode === 'live'
                    ? 'Live Gemini Multimodal Analysis'
                    : 'Synthetic Demonstration Fixture')}
              </strong>
            </span>
          </div>
          <h1 id="command-centre-title" className="text-2xl font-bold text-[#F8FAFC]">
            {scenario.name}
          </h1>
          <p className="text-sm text-[#CBD5E1]">{scenario.summary}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelPipeline}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F87171] text-[#070B14] text-xs font-bold hover:bg-[#FCA5A5] transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel Execution</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('vision-intelligence')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#070B14] border border-slate-700 hover:border-[#00D9FF] text-[#F8FAFC] text-xs font-medium transition-colors whitespace-nowrap"
              >
                <span>Open Vision Lab</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports-exports')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#070B14] border border-slate-700 hover:border-[#14B8A6] text-[#F8FAFC] text-xs font-medium transition-colors whitespace-nowrap"
              >
                <span>Export GeoJSON / CSV</span>
              </button>
            </>
          )}
        </div>
      </section>

      {pipelineError && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#F87171]/60 bg-[#F87171]/10 text-sm text-[#F87171]"
        >
          <strong>Pipeline Error:</strong> {pipelineError}
        </div>
      )}

      {/* 8 Shared Computed KPI Metrics */}
      <section aria-label="Operational Intelligence Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-[#101827] border border-slate-800 rounded-xl p-4 space-y-1"
          >
            <p className="text-xs text-[#CBD5E1] font-medium">{kpi.label}</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#F8FAFC]">
              {kpi.value}
            </p>
            <p className="text-xs text-slate-400">{kpi.detail}</p>
          </div>
        ))}
      </section>

      {/* Main Split: Interactive Map + Commander Briefing & Severity Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section
          aria-labelledby="cc-map-heading"
          className="xl:col-span-7 bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="cc-map-heading" className="text-base font-semibold text-[#F8FAFC]">
              Tactical Geospatial Situation Map
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('geospatial-intelligence')}
              className="text-xs font-medium text-[#00D9FF] hover:underline"
            >
              Open Full GIS Lab
            </button>
          </div>
          <LeafletMapPanel
            center={scenario.mapCenter}
            zoom={scenario.mapZoom}
            detections={detections}
            roadNodes={scenario.roadNodes}
            roadSegments={scenario.roadSegments}
            facilities={scenario.facilities}
            populationZones={scenario.populationZones}
            priorityZones={zones}
            uploadedGeoPoints={uploadedGeoPoints}
            selectedDetectionId={selectedDetectionId}
            onSelectDetection={onSelectDetection}
            enableOnlineTiles={enableOnlineTiles}
            heightClass="h-[340px]"
          />
        </section>

        <div className="xl:col-span-5 space-y-6">
          <section
            aria-labelledby="cc-briefing-heading"
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 id="cc-briefing-heading" className="text-base font-semibold text-[#F8FAFC]">
              Commander Briefing
            </h2>
            {pipelineOutput ? (
              <ul className="space-y-2 text-xs text-[#CBD5E1] list-disc pl-4">
                {pipelineOutput.commander_briefing.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#CBD5E1]">
                Run the intelligence pipeline to generate evidence-grounded briefing findings.
              </p>
            )}
          </section>

          <section
            aria-labelledby="cc-severity-heading"
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 id="cc-severity-heading" className="text-base font-semibold text-[#F8FAFC]">
              Disaster Severity Distribution
            </h2>
            <SeverityDistributionChart detections={detections} />
          </section>
        </div>
      </div>

      {/* Five-Agent Status + Incident Timeline + Resource Utilisation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section
          aria-labelledby="cc-agents-heading"
          className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="cc-agents-heading" className="text-base font-semibold text-[#F8FAFC]">
              Five-Agent Execution Status
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('agent-orchestrator')}
              className="text-xs font-medium text-[#00D9FF] hover:underline"
            >
              Inspect Trace
            </button>
          </div>
          <ul className="divide-y divide-slate-800">
            {agentTrace.map((agent) => (
              <li key={agent.agent_id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#F8FAFC] truncate">{agent.agent_name}</p>
                  <p className="text-[11px] font-mono tabular-nums text-[#CBD5E1]">
                    {agent.duration_ms} ms
                  </p>
                </div>
                <AgentStatusLabel status={agent.status} />
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="cc-timeline-heading"
          className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
        >
          <h2 id="cc-timeline-heading" className="text-base font-semibold text-[#F8FAFC]">
            Multisensor Incident Timeline
          </h2>
          <ol className="space-y-3">
            {scenario.timeline.map((evt) => (
              <li key={evt.id} className="border-b border-slate-800/80 pb-2.5 last:border-b-0">
                <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
                  <span className="font-mono tabular-nums text-[#00D9FF]">{evt.modality}</span>
                  <span className="font-mono tabular-nums">{evt.timestamp}</span>
                </div>
                <p className="text-xs font-semibold text-[#F8FAFC] mt-0.5">{evt.title}</p>
                <p className="text-xs text-[#CBD5E1] mt-0.5">{evt.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="cc-resources-heading"
          className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 id="cc-resources-heading" className="text-base font-semibold text-[#F8FAFC]">
              Priority Zones &amp; Resource Utilisation
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('resource-planner')}
              className="text-xs font-medium text-[#00D9FF] hover:underline"
            >
              Manage Plan
            </button>
          </div>

          {plan && (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-[#CBD5E1]">
                <span>Primary Unit Utilisation</span>
                <span className="font-mono tabular-nums font-semibold text-[#F8FAFC]">
                  {plan.utilization_percent}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#070B14] border border-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#14B8A6]"
                  style={{ width: `${Math.min(100, plan.utilization_percent)}%` }}
                />
              </div>
            </div>
          )}

          <ul className="divide-y divide-slate-800 pt-1">
            {zones.slice(0, 4).map((z) => (
              <li key={z.zone_id} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#F8FAFC] truncate">
                    #{z.priority_rank} {z.zone_name}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#CBD5E1]">
                    Score {z.priority_score}/100 · {z.operational_feasibility}
                  </p>
                </div>
                <SeverityLabel level={z.classification} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
};
