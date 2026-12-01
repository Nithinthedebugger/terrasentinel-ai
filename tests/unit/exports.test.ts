import { describe, expect, it } from 'vitest';
import {
  buildDetectionsCsv,
  buildGeoJsonFeatureCollection,
  CSV_DETECTION_HEADERS,
} from '../../src/exporters/exportGenerators';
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
    recommended_action: '=CMD("calc")', // formula injection attempt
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

describe('GeoJSON and CSV Export Validation', () => {
  it('produces valid RFC 7946 GeoJSON with longitude-first coordinates and null geometry for missing telemetry', () => {
    const fc = buildGeoJsonFeatureCollection(SAMPLE_RECORDS);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2);

    const feat1 = fc.features[0];
    expect(feat1.type).toBe('Feature');
    expect(feat1.geometry).not.toBeNull();
    expect(feat1.geometry?.type).toBe('Point');
    expect(feat1.geometry?.coordinates).toEqual([80.2645, 13.0285]); // [lon, lat]

    const feat2 = fc.features[1];
    expect(feat2.geometry).toBeNull(); // never [0, 0]

    // Required 16 properties check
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
});
