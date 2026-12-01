import type {
  CombinedDetectionRecord,
  DigitalTwinComparison,
  DigitalTwinParams,
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  StructuredPipelineOutput,
} from '../types/domain';
import { escapeCsvCell, validateCoordinates } from '../validation/security';

/**
 * Generates an RFC 7946 compliant GeoJSON FeatureCollection.
 * - Uses [longitude, latitude] coordinate ordering.
 * - Uses geometry: null when valid geographic coordinates are missing (never [0, 0]).
 */
export function buildGeoJsonFeatureCollection(
  detections: CombinedDetectionRecord[]
): GeoJsonFeatureCollection {
  const features: GeoJsonFeature[] = detections.map((det) => {
    const hasCoords =
      det.latitude !== null &&
      det.longitude !== null &&
      validateCoordinates(det.latitude, det.longitude).valid;

    return {
      type: 'Feature',
      geometry: hasCoords
        ? {
            type: 'Point',
            coordinates: [det.longitude as number, det.latitude as number],
          }
        : null,
      properties: {
        detection_id: det.detection_id,
        object_class: det.object_class,
        bounding_box: det.bounding_box,
        latitude: det.latitude,
        longitude: det.longitude,
        damage_severity: det.damage_severity,
        confidence: det.confidence,
        priority_rank: det.priority_rank,
        priority_score: det.priority_score,
        telemetry_status: det.telemetry_status,
        recommended_action: det.recommended_action,
        timestamp: det.timestamp,
        sensor_modality: det.sensor_modality,
        data_provenance: det.data_provenance,
        uncertainty_notes: det.uncertainty_notes,
        requires_human_review: det.requires_human_review,
      },
    };
  });

  return {
    type: 'FeatureCollection',
    features,
  };
}

export const CSV_DETECTION_HEADERS = [
  'detection_id',
  'object_class',
  'bounding_box',
  'latitude',
  'longitude',
  'damage_severity',
  'confidence',
  'priority_rank',
  'priority_score',
  'telemetry_status',
  'recommended_action',
  'timestamp',
  'sensor_modality',
  'data_provenance',
  'uncertainty_notes',
  'requires_human_review',
] as const;

export function buildDetectionsCsv(detections: CombinedDetectionRecord[]): string {
  const headerLine = CSV_DETECTION_HEADERS.join(',');
  const rows = detections.map((d) => {
    const cells = [
      d.detection_id,
      d.object_class,
      JSON.stringify(d.bounding_box),
      d.latitude ?? '',
      d.longitude ?? '',
      d.damage_severity,
      d.confidence ?? '',
      d.priority_rank ?? '',
      d.priority_score ?? '',
      d.telemetry_status,
      d.recommended_action,
      d.timestamp,
      d.sensor_modality,
      d.data_provenance,
      d.uncertainty_notes,
      d.requires_human_review,
    ];
    return cells.map(escapeCsvCell).join(',');
  });

  return [headerLine, ...rows].join('\n');
}

export function buildCommanderBriefingReport(output: StructuredPipelineOutput): string {
  return [
    `# TerraSentinel AI — Commander Briefing`,
    `Execution ID: ${output.execution_id}`,
    `Scenario: ${output.scenario_name}`,
    `Data Provenance: ${output.data_provenance}`,
    '',
    '## Key Evidence-Grounded Findings',
    ...output.commander_briefing.map((line, i) => `${i + 1}. ${line}`),
    '',
    '## Telemetry Caveats',
    ...output.telemetry_caveats.map((c) => `- ${c}`),
    '',
    '## Operational Warnings',
    ...output.warnings.map((w) => `- ${w}`),
  ].join('\n');
}

export function buildAgentExecutionReport(output: StructuredPipelineOutput): string {
  return JSON.stringify(
    {
      execution_id: output.execution_id,
      scenario_name: output.scenario_name,
      data_provenance: output.data_provenance,
      agent_trace: output.agent_trace,
    },
    null,
    2
  );
}

export function buildGeoreferencingReport(output: StructuredPipelineOutput): string {
  return JSON.stringify(output.georeferencing_accuracy, null, 2);
}

export function buildResourceAllocationReport(output: StructuredPipelineOutput): string {
  return JSON.stringify(output.resource_deployment_plan, null, 2);
}

export function buildDigitalTwinComparisonReport(
  scenarioName: string,
  params: DigitalTwinParams,
  comparison: DigitalTwinComparison
): string {
  return JSON.stringify(
    {
      report_type: 'TerraSentinel AI — Disaster Digital Twin Comparison',
      scenario_name: scenarioName,
      disclaimer: comparison.disclaimer,
      parameters: params,
      baseline: comparison.baseline,
      simulated: comparison.simulated,
      simulated_priority_zones: comparison.simulatedZones,
      simulated_allocations: comparison.simulatedPlan.allocations,
    },
    null,
    2
  );
}

export function triggerBrowserDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
