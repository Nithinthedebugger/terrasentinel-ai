import React, { useMemo, useState } from 'react';
import { LeafletMapPanel } from '../components/LeafletMapPanel';
import { evaluateRoadAccessibility } from '../georeferencing/routing';
import type { ScenarioDataset, StructuredPipelineOutput } from '../types/domain';

interface GeospatialIntelligencePageProps {
  scenario: ScenarioDataset;
  pipelineOutput: StructuredPipelineOutput | null;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  enableOnlineTiles: boolean;
  uploadedGeoPoints: Array<{ id: string; label: string; lat: number; lon: number }>;
}

export const GeospatialIntelligencePage: React.FC<GeospatialIntelligencePageProps> = ({
  scenario,
  pipelineOutput,
  selectedDetectionId,
  onSelectDetection,
  enableOnlineTiles,
  uploadedGeoPoints,
}) => {
  const [targetZoneId, setTargetZoneId] = useState<string>(
    scenario.populationZones[0]?.id ?? ''
  );

  const detections = pipelineOutput?.detections ?? [];
  const zones = pipelineOutput?.priority_zones ?? [];
  const benchmark = pipelineOutput?.georeferencing_accuracy;

  const depot = scenario.facilities.find((f) => f.type === 'depot') ?? scenario.facilities[0];
  const selectedZone =
    zones.find((z) => z.zone_id === targetZoneId) ?? zones[0] ?? null;

  const routeEval = useMemo(() => {
    if (!depot || !selectedZone || selectedZone.centroid_lat === null || selectedZone.centroid_lon === null) {
      return null;
    }
    return evaluateRoadAccessibility(
      depot.lat,
      depot.lon,
      selectedZone.centroid_lat,
      selectedZone.centroid_lon,
      scenario.roadNodes,
      scenario.roadSegments,
      { strictVerifiedOnly: true }
    );
  }, [depot, selectedZone, scenario.roadNodes, scenario.roadSegments]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Geospatial Intelligence &amp; Mathematical Georeferencing
        </h1>
        <p className="text-xs text-[#CBD5E1] mt-0.5">
          Deterministic pinhole-camera projection in ENU/WGS84 coordinates and Dijkstra road accessibility excluding blocked segments.
        </p>
      </div>

      {/* Interactive Map & Table */}
      <section className="bg-[#101827] border border-slate-800 rounded-xl p-5">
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
          heightClass="h-[440px]"
        />
      </section>

      {/* Road Accessibility Route Analyzer */}
      <section
        aria-labelledby="route-analyzer-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="route-analyzer-heading" className="text-base font-semibold text-[#F8FAFC]">
              Graph-Based Road Accessibility Check
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              Origin: {depot?.name ?? 'Staging Depot'} · Explicitly excludes blocked corridors and flags unverified segments.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="route-target-zone" className="text-xs text-[#CBD5E1]">
              Target Zone
            </label>
            <select
              id="route-target-zone"
              value={selectedZone?.zone_id ?? ''}
              onChange={(e) => setTargetZoneId(e.target.value)}
              className="bg-[#070B14] border border-slate-500 rounded-lg px-3 py-1.5 min-h-[34px] text-xs text-[#F8FAFC]"
            >
              {zones.map((z) => (
                <option key={z.zone_id} value={z.zone_id}>
                  #{z.priority_rank} {z.zone_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {routeEval ? (
          <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-[#CBD5E1]">Route Status</p>
              <p
                className={`text-sm font-bold mt-1 ${
                  routeEval.feasible ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}
              >
                {routeEval.feasible ? 'Verified-Open Corridor (Simulated)' : 'No verified feasible route'}
              </p>
            </div>
            <div>
              <p className="text-[#CBD5E1]">Estimated Graph Distance</p>
              <p className="text-sm font-mono tabular-nums text-[#F8FAFC] mt-1">
                {routeEval.totalDistanceMeters !== null ? `${routeEval.totalDistanceMeters} m` : 'Unavailable'}
              </p>
            </div>
            <div>
              <p className="text-[#CBD5E1]">Assessment Note</p>
              <p className="text-[#CBD5E1] mt-1">{routeEval.reason}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#CBD5E1]">Select a zone with valid coordinates to evaluate road access.</p>
        )}
      </section>

      {/* Georeferencing Accuracy Panel */}
      <section
        aria-labelledby="georef-accuracy-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="georef-accuracy-heading" className="text-base font-semibold text-[#F8FAFC]">
              Georeferencing Accuracy Benchmark Panel
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              {benchmark?.benchmarkType ?? 'Synthetic Independent Reference Benchmark'} · Target MPE &lt; {benchmark?.targetAccuracyMeters ?? 10} metres
            </p>
          </div>
          <div className="text-xs font-mono">
            Status:{' '}
            <span
              className={`font-bold ${
                benchmark?.status === 'pass'
                  ? 'text-[#4ADE80]'
                  : benchmark?.status === 'fail'
                  ? 'text-[#F87171]'
                  : 'text-[#FBBF24]'
              }`}
            >
              {benchmark?.status.toUpperCase() ?? 'INSUFFICIENT-DATA'}
            </span>
          </div>
        </div>

        {benchmark && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-[#CBD5E1]">Mean Positional Error (MPE)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#F8FAFC] mt-0.5">
                  {benchmark.meanPositionalErrorMeters !== null
                    ? `${benchmark.meanPositionalErrorMeters} m`
                    : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-[#CBD5E1]">RMSE</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#F8FAFC] mt-0.5">
                  {benchmark.rmseMeters !== null ? `${benchmark.rmseMeters} m` : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-[#CBD5E1]">Max Positional Error</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#F8FAFC] mt-0.5">
                  {benchmark.maxPositionalErrorMeters !== null
                    ? `${benchmark.maxPositionalErrorMeters} m`
                    : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                <p className="text-[#CBD5E1]">Valid Checkpoints</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#F8FAFC] mt-0.5">
                  {benchmark.validCheckpointCount} / {benchmark.totalCheckpointCount}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#070B14]/70">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[#CBD5E1] bg-[#101827]">
                    <th scope="col" className="py-2.5 px-3">Checkpoint</th>
                    <th scope="col" className="py-2.5 px-3">Estimated Lat / Lon</th>
                    <th scope="col" className="py-2.5 px-3">Ground Truth Lat / Lon</th>
                    <th scope="col" className="py-2.5 px-3 text-right">Error (m)</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.details.map((cp) => (
                    <tr key={cp.checkpointId} className="border-b border-slate-800/70">
                      <td className="py-2 px-3">
                        <span className="font-mono text-[#00D9FF]">{cp.checkpointId}</span>{' '}
                        <span className="text-[#F8FAFC]">{cp.label}</span>
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#F8FAFC]">
                        {cp.estimatedLat !== null && cp.estimatedLon !== null
                          ? `${cp.estimatedLat.toFixed(6)}, ${cp.estimatedLon.toFixed(6)}`
                          : 'null'}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[#CBD5E1]">
                        {cp.groundTruthLat.toFixed(6)}, {cp.groundTruthLon.toFixed(6)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-[#F8FAFC]">
                        {cp.errorMeters !== null ? `${cp.errorMeters} m` : 'Invalid'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs text-[#FBBF24]">{benchmark.caveat}</p>
          </>
        )}
      </section>
    </div>
  );
};
