import { describe, expect, it } from 'vitest';
import { runSequentialIntelligencePipeline } from '../../src/agents/orchestrator';
import { SCENARIOS } from '../../src/data/scenarios';
import {
  buildAgentExecutionReport,
  buildCommanderBriefingReport,
  buildDetectionsCsv,
  buildDigitalTwinComparisonReport,
  buildGeoJsonFeatureCollection,
  buildGeoreferencingReport,
  buildResourceAllocationReport,
  CSV_DETECTION_HEADERS,
} from '../../src/exporters/exportGenerators';
import { getDefaultDigitalTwinParams, runDigitalTwinSimulation } from '../../src/planning/digitalTwin';
import type { CombinedDetectionRecord } from '../../src/types/domain';

const SAMPLE_RECORDS: CombinedDetectionRecord[] = [
  {
    detection_id: 'DET-101',
    object_class: 'building',
    bounding_box: [100, 120, 80, 90],
    latitude: 13.0285,
    longitude: 80.2645,
    damage_severity: 'Major',
    confidence: 0.92,
    priority_rank: 1,
    priority_score: 84.5,
    telemetry_status: 'valid',
    recommended_action: 'Inspect structural integrity',
    timestamp: '2026-11-30T08:15:00Z',
    sensor_modality: 'Optical',
    data_provenance: 'Synthetic Demonstration Fixture',
    uncertainty_notes: 'Shadow interference',
    requires_human_review: true,
    visual_evidence: 'Damaged roof',
    observable_changes: 'Roof displacement',
    nearest_hospital_distance_m: 410,
    nearest_shelter_distance_m: 310,
    zone_id: 'zone-1',
  },
  {
    detection_id: 'DET-102',
    object_class: 'person',
    bounding_box: [200, 210, 25, 35],
    latitude: null,
    longitude: null,
    damage_severity: 'Unknown',
    confidence: null,
    priority_rank: 2,
    priority_score: 62.0,
    telemetry_status: 'missing_telemetry',
    recommended_action: '=CMD("calc")',
    timestamp: '2026-11-30T08:20:00Z',
    sensor_modality: 'UAV',
    data_provenance: 'User Uploaded Telemetry',
    uncertainty_notes: 'Missing GNSS; "quoted, field" test',
    requires_human_review: true,
    visual_evidence: 'Pedestrian on roof',
    observable_changes: 'Unknown baseline',
    nearest_hospital_distance_m: null,
    nearest_shelter_distance_m: null,
    zone_id: 'zone-1',
  },
];

describe('GeoJSON, CSV, and Report Export Generators', () => {
  it('produces valid RFC 7946 GeoJSON with longitude-first coordinates and null geometry for missing telemetry', () => {
    const fc = buildGeoJsonFeatureCollection(SAMPLE_RECORDS);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2);

    const feat1 = fc.features[0];
    expect(feat1.type).toBe('Feature');
    expect(feat1.geometry).not.toBeNull();
    expect(feat1.geometry?.type).toBe('Point');
    expect(feat1.geometry?.coordinates).toEqual([80.2645, 13.0285]);

    const feat2 = fc.features[1];
    expect(feat2.geometry).toBeNull();

    for (const key of CSV_DETECTION_HEADERS) {
      expect(Object.prototype.hasOwnProperty.call(feat1.properties, key)).toBe(true);
    }
  });

  it('escapes CSV cells properly and neutralizes spreadsheet formula injection', () => {
    const csv = buildDetectionsCsv(SAMPLE_RECORDS);
    const lines = csv.split('\n');
    expect(lines.length).toBe(3);
    expect(lines[0]).toBe(CSV_DETECTION_HEADERS.join(','));
    expect(lines[2]).toContain("'=CMD(\"\"calc\"\")");
    expect(lines[2]).toContain('"Missing GNSS; ""quoted, field"" test"');
  });

  it('builds complete Markdown and JSON intelligence reports', async () => {
    const scenario = SCENARIOS[0];
    const output = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });

    const md = buildCommanderBriefingReport(output);
    expect(md).toContain('# TerraSentinel AI — Commander Briefing');
    expect(md).toContain(output.execution_id);

    const agentJson = JSON.parse(buildAgentExecutionReport(output)) as { agent_trace: unknown[] };
    expect(agentJson.agent_trace).toHaveLength(5);

    const georefJson = JSON.parse(buildGeoreferencingReport(output)) as { status: string };
    expect(georefJson.status).toBe('pass');

    const resJson = JSON.parse(buildResourceAllocationReport(output)) as { allocations: unknown[] };
    expect(resJson.allocations.length).toBe(scenario.populationZones.length);

    const params = getDefaultDigitalTwinParams(scenario);
    const cmp = await runDigitalTwinSimulation(
      scenario,
      scenario.rawDetections,
      output.detections.map((d) => ({
        detection_id: d.detection_id,
        damage_severity: d.damage_severity,
        observable_changes: d.observable_changes,
        evidence_summary: d.visual_evidence,
        uncertainty_notes: d.uncertainty_notes,
        requires_human_review: d.requires_human_review,
      })),
      output.detections.map((d) => ({
        detection_id: d.detection_id,
        latitude: d.latitude,
        longitude: d.longitude,
        telemetry_status: d.telemetry_status,
        positional_uncertainty_meters: null,
        road_accessible: true,
        route_status: 'verified_open',
        nearest_hospital_name: null,
        nearest_hospital_distance_m: d.nearest_hospital_distance_m,
        nearest_shelter_name: null,
        nearest_shelter_distance_m: d.nearest_shelter_distance_m,
        critical_infrastructure_impact: 0.5,
        missing_geographic_info: [],
        route_path_coords: [],
      })),
      output.priority_zones,
      output.resource_deployment_plan,
      params
    );

    const twinJson = JSON.parse(buildDigitalTwinComparisonReport(scenario.name, params, cmp)) as {
      report_type: string;
    };
    expect(twinJson.report_type).toContain('Digital Twin Comparison');
  });
});
