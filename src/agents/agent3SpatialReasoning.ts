import { WGS84_CONSTANTS } from '../config/constants';
import {
  evaluateGeoreferencingBenchmark,
  getGroundAnchorPixel,
  haversineDistanceMeters,
  projectPixelToWgs84,
} from '../georeferencing/pinhole';
import { evaluateRoadAccessibility } from '../georeferencing/routing';
import type {
  AgentTraceEntry,
  CameraIntrinsics,
  DamageAssessment,
  DataProvenance,
  GeoreferencingBenchmarkResult,
  GnssPose,
  RawDetection,
  ScenarioDataset,
  SpatialAssessment,
} from '../types/domain';

export interface Agent3Input {
  detections: RawDetection[];
  damageAssessments: DamageAssessment[];
  scenario: ScenarioDataset;
  intrinsicsOverride?: CameraIntrinsics | null;
  poseOverride?: GnssPose | null;
  provenance: DataProvenance;
  signal?: AbortSignal;
}

export interface Agent3Output {
  spatialAssessments: SpatialAssessment[];
  benchmark: GeoreferencingBenchmarkResult;
  trace: AgentTraceEntry;
}

export async function runAgent3SpatialReasoning(input: Agent3Input): Promise<Agent3Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 3 execution cancelled.', 'AbortError');
  }
  if (!Array.isArray(input.detections) || !Array.isArray(input.damageAssessments)) {
    throw new Error('Agent 3 requires validated detections and damage arrays from upstream agents.');
  }

  const intrinsics =
    input.intrinsicsOverride === undefined
      ? input.scenario.cameraIntrinsics
      : input.intrinsicsOverride;
  const pose =
    input.poseOverride === undefined ? input.scenario.gnssPose : input.poseOverride;

  const depot =
    input.scenario.facilities.find((f) => f.type === 'depot' && f.operationalStatus === 'operational') ??
    input.scenario.facilities[0];
  const hospitals = input.scenario.facilities.filter((f) => f.type === 'hospital');
  const shelters = input.scenario.facilities.filter((f) => f.type === 'shelter');

  const damageById = new Map(input.damageAssessments.map((d) => [d.detection_id, d]));

  const spatialAssessments: SpatialAssessment[] = input.detections.map((det) => {
    const missingInfo: string[] = [];

    if (!intrinsics) {
      missingInfo.push('Camera intrinsic parameters missing');
    }
    if (!pose) {
      missingInfo.push('GNSS pose and orientation telemetry missing');
    }

    const anchorMode =
      det.ground_anchor ?? (det.object_class === 'road_blockage' ? 'center' : 'bottom-center');
    const [anchorU, anchorV] = getGroundAnchorPixel(det.bounding_box, anchorMode);
    const proj = projectPixelToWgs84(anchorU, anchorV, intrinsics, pose);

    if (!proj.valid) {
      missingInfo.push(proj.reason);
      return {
        detection_id: det.detection_id,
        latitude: null,
        longitude: null,
        telemetry_status: !intrinsics || !pose ? 'missing_telemetry' : 'invalid_projection',
        positional_uncertainty_meters: null,
        road_accessible: null,
        route_status: 'no_verified_route',
        nearest_hospital_name: null,
        nearest_hospital_distance_m: null,
        nearest_shelter_name: null,
        nearest_shelter_distance_m: null,
        critical_infrastructure_impact: 0,
        missing_geographic_info: missingInfo,
        route_path_coords: [],
      };
    }

    const lat = proj.latitude;
    const lon = proj.longitude;

    // Nearest hospital & shelter Haversine distance
    let nearestHospital: { name: string; distance: number } | null = null;
    for (const h of hospitals) {
      const d = haversineDistanceMeters(lat, lon, h.lat, h.lon);
      if (!nearestHospital || d < nearestHospital.distance) {
        nearestHospital = { name: h.name, distance: Number(d.toFixed(1)) };
      }
    }

    let nearestShelter: { name: string; distance: number } | null = null;
    for (const s of shelters) {
      const d = haversineDistanceMeters(lat, lon, s.lat, s.lon);
      if (!nearestShelter || d < nearestShelter.distance) {
        nearestShelter = { name: s.name, distance: Number(d.toFixed(1)) };
      }
    }

    // Graph-based road accessibility from staging depot
    const route = depot
      ? evaluateRoadAccessibility(
          depot.lat,
          depot.lon,
          lat,
          lon,
          input.scenario.roadNodes,
          input.scenario.roadSegments,
          { strictVerifiedOnly: true }
        )
      : null;

    if (route && !route.feasible) {
      missingInfo.push(route.reason);
    }

    const zone = input.scenario.populationZones.find((z) => z.id === det.zone_id);
    const dmg = damageById.get(det.detection_id);
    let infraImpact = zone?.infrastructureImpactScore ?? 0.35;
    if (det.object_class === 'road_blockage') {
      infraImpact = Math.max(infraImpact, 0.85);
    } else if (dmg?.damage_severity === 'Destroyed') {
      infraImpact = Math.max(infraImpact, 0.8);
    }

    return {
      detection_id: det.detection_id,
      latitude: lat,
      longitude: lon,
      telemetry_status: 'valid',
      positional_uncertainty_meters: proj.estimatedUncertaintyMeters,
      road_accessible: route ? route.feasible : null,
      route_status: route ? route.status : 'no_verified_route',
      nearest_hospital_name: nearestHospital?.name ?? null,
      nearest_hospital_distance_m: nearestHospital?.distance ?? null,
      nearest_shelter_name: nearestShelter?.name ?? null,
      nearest_shelter_distance_m: nearestShelter?.distance ?? null,
      critical_infrastructure_impact: Number(infraImpact.toFixed(2)),
      missing_geographic_info: missingInfo,
      route_path_coords: route?.pathCoordinates ?? [],
    };
  });

  const benchmark = evaluateGeoreferencingBenchmark(
    input.scenario.checkpoints,
    intrinsics,
    pose,
    input.provenance === 'User Uploaded Telemetry'
      ? 'User Telemetry Benchmark'
      : 'Synthetic Independent Reference Benchmark',
    WGS84_CONSTANTS.SYNTHETIC_BENCHMARK_TARGET_METERS
  );

  const validCount = spatialAssessments.filter((s) => s.telemetry_status === 'valid').length;
  const accessibleCount = spatialAssessments.filter((s) => s.road_accessible === true).length;

  const duration = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  return {
    spatialAssessments,
    benchmark,
    trace: {
      agent_id: 'agent-3',
      agent_name: 'Agent 3 · Spatial Reasoning & Georeferencing',
      status: 'completed',
      progress_percent: 100,
      duration_ms: duration,
      input_references: [
        ...(input.detections.length > 0
          ? input.detections.map((d) => `agent-2:${d.detection_id}`)
          : ['agent-2:empty-dataset']),
        `checkpoints:${input.scenario.checkpoints.length}`,
        `road-edges:${input.scenario.roadSegments.length}`,
      ],
      input_summary: `${input.detections.length} detections + ${input.scenario.checkpoints.length} independent checkpoints + ${input.scenario.roadSegments.length} road edges.`,
      output_summary: `Georeferenced ${validCount}/${input.detections.length} detections; ${accessibleCount} have verified-open road paths; benchmark MPE = ${benchmark.meanPositionalErrorMeters !== null ? `${benchmark.meanPositionalErrorMeters}m` : 'N/A'}.`,
      evidence_references:
        spatialAssessments.length > 0
          ? spatialAssessments.map((s) => `${s.detection_id}:${s.telemetry_status}`)
          : ['empty-dataset'],
      decision_rationale:
        'Computed WGS84 ground intersections strictly via deterministic pinhole matrix math and Dijkstra road graph excluding blocked segments.',
      data_provenance: 'Deterministic Local Pipeline',
      error_message: null,
    },
  };
}
