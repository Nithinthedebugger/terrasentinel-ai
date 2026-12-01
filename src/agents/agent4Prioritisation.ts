import { SCORING_CONFIG } from '../config/constants';
import type {
  AgentTraceEntry,
  DamageAssessment,
  DataProvenance,
  PriorityClassification,
  PriorityZone,
  RawDetection,
  ScenarioDataset,
  SpatialAssessment,
} from '../types/domain';

export interface PriorityWeights {
  damageSeverity: number;
  urgencyOfNeeds: number;
  populationVulnerability: number;
  criticalInfrastructureImpact: number;
  accessibilityConstraint: number;
}

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  damageSeverity: SCORING_CONFIG.WEIGHTS.damageSeverity,
  urgencyOfNeeds: SCORING_CONFIG.WEIGHTS.urgencyOfNeeds,
  populationVulnerability: SCORING_CONFIG.WEIGHTS.populationVulnerability,
  criticalInfrastructureImpact: SCORING_CONFIG.WEIGHTS.criticalInfrastructureImpact,
  accessibilityConstraint: SCORING_CONFIG.WEIGHTS.accessibilityConstraint,
};

export interface Agent4Input {
  detections: RawDetection[];
  damageAssessments: DamageAssessment[];
  spatialAssessments: SpatialAssessment[];
  scenario: ScenarioDataset;
  provenance: DataProvenance;
  weights?: PriorityWeights;
  severityMultiplier?: number;
  vulnerabilityMultiplier?: number;
  roadAccessibilityFactor?: number;
  signal?: AbortSignal;
}

export interface Agent4Output {
  priorityZones: PriorityZone[];
  trace: AgentTraceEntry;
}

function classifyPriorityScore(score: number): PriorityClassification {
  if (score >= SCORING_CONFIG.CLASSIFICATION_THRESHOLDS.CRITICAL) return 'Critical';
  if (score >= SCORING_CONFIG.CLASSIFICATION_THRESHOLDS.HIGH) return 'High';
  if (score >= SCORING_CONFIG.CLASSIFICATION_THRESHOLDS.MEDIUM) return 'Medium';
  return 'Low';
}

export async function runAgent4Prioritisation(input: Agent4Input): Promise<Agent4Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 4 execution cancelled.', 'AbortError');
  }

  const weights = input.weights ?? DEFAULT_PRIORITY_WEIGHTS;
  const sevMult = input.severityMultiplier ?? 1.0;
  const vulnMult = input.vulnerabilityMultiplier ?? 1.0;
  const roadFactor = input.roadAccessibilityFactor ?? 1.0;

  const damageMap = new Map(input.damageAssessments.map((d) => [d.detection_id, d]));
  const spatialMap = new Map(input.spatialAssessments.map((s) => [s.detection_id, s]));

  // Group detections by population zone; create fallback zone if uploaded detections have unassigned zone_id
  const zonesToEvaluate = [...input.scenario.populationZones];
  const knownZoneIds = new Set(zonesToEvaluate.map((z) => z.id));
  const unassigned = input.detections.filter((d) => !d.zone_id || !knownZoneIds.has(d.zone_id));

  if (unassigned.length > 0 && zonesToEvaluate.length === 0) {
    zonesToEvaluate.push({
      id: 'zone-uploaded',
      name: 'Uploaded Observation Sector',
      vulnerabilityIndex: 0.65,
      criticalInfrastructureNearby: false,
      infrastructureImpactScore: 0.5,
      polygon: [],
      description: 'Zone generated from user-uploaded telemetry.',
    });
  }

  const rawScoredZones: Array<Omit<PriorityZone, 'priority_rank'>> = zonesToEvaluate.map((zone, idx) => {
    const zoneDetections = input.detections.filter(
      (d) => d.zone_id === zone.id || (idx === 0 && (!d.zone_id || !knownZoneIds.has(d.zone_id)))
    );

    const missingInfo: string[] = [];
    if (zoneDetections.length === 0) {
      missingInfo.push('No direct object detections inside this zone boundary in current pass.');
    }

    // 1. Damage severity normalized [0..1]
    const avgSeverityNorm =
      zoneDetections.length > 0
        ? zoneDetections.reduce((acc, d) => {
            const dmg = damageMap.get(d.detection_id);
            return acc + SCORING_CONFIG.SEVERITY_NORMALIZED[dmg?.damage_severity ?? 'Unknown'];
          }, 0) / zoneDetections.length
        : 0.35;
    const damageFactor = Math.min(1, avgSeverityNorm * sevMult);

    // 2. Urgency of observed needs [0..1]
    const peopleCount = zoneDetections.filter((d) => d.object_class === 'person').length;
    const vehicleCount = zoneDetections.filter((d) => d.object_class === 'vehicle').length;
    const blockageCount = zoneDetections.filter((d) => d.object_class === 'road_blockage').length;
    const destroyedCount = zoneDetections.filter(
      (d) => damageMap.get(d.detection_id)?.damage_severity === 'Destroyed'
    ).length;

    const rawUrgency = Math.min(
      1,
      0.25 +
        peopleCount * 0.22 +
        destroyedCount * 0.24 +
        blockageCount * 0.14 +
        vehicleCount * 0.1
    );
    const urgencyFactor = Math.min(1, rawUrgency * (0.6 + 0.4 * sevMult));

    // 3. Population vulnerability [0..1]
    const vulnerabilityFactor = Math.min(1, zone.vulnerabilityIndex * vulnMult);

    // 4. Critical infrastructure impact [0..1]
    const infraFactor = Math.min(
      1,
      zone.infrastructureImpactScore * (zone.criticalInfrastructureNearby ? 1.0 : 0.85) +
        blockageCount * 0.08
    );

    // 5. Accessibility constraint factor [0..1] & separate operational feasibility
    const spatials = zoneDetections
      .map((d) => spatialMap.get(d.detection_id))
      .filter((s): s is SpatialAssessment => Boolean(s));

    const hasMissingTelemetry = spatials.some((s) => s.telemetry_status !== 'valid');
    if (hasMissingTelemetry) {
      missingInfo.push('One or more detections lack GNSS/camera telemetry for exact coordinates.');
    }

    const accessibleCount = spatials.filter((s) => s.road_accessible === true).length;
    const blockedCount = spatials.filter((s) => s.road_accessible === false).length;

    let operationalFeasibility: PriorityZone['operational_feasibility'];
    let accessibilityConstraint: number;

    if (
      roadFactor <= SCORING_CONFIG.INACCESSIBLE_ROAD_FACTOR_THRESHOLD ||
      (spatials.length > 0 && accessibleCount === 0 && blockedCount > 0)
    ) {
      operationalFeasibility = 'Inaccessible';
      accessibilityConstraint = 0.95;
    } else if (
      roadFactor < SCORING_CONFIG.CONSTRAINED_ROAD_FACTOR_THRESHOLD ||
      blockedCount > 0 ||
      hasMissingTelemetry
    ) {
      operationalFeasibility = 'Constrained';
      accessibilityConstraint = Math.min(1, 0.55 + (1 - roadFactor) * 0.4);
    } else {
      operationalFeasibility = 'Feasible';
      accessibilityConstraint = Math.max(0.15, 0.3 * (1 - roadFactor + 0.5));
    }

    const weightedScore =
      (damageFactor * weights.damageSeverity +
        urgencyFactor * weights.urgencyOfNeeds +
        vulnerabilityFactor * weights.populationVulnerability +
        infraFactor * weights.criticalInfrastructureImpact +
        accessibilityConstraint * weights.accessibilityConstraint) *
      100;

    const priorityScore = Number(Math.max(0, Math.min(100, weightedScore)).toFixed(1));
    const urgencyScore = Number((urgencyFactor * 100).toFixed(1));

    // Zone centroid from valid projected detections or zone polygon
    const validSpatials = spatials.filter(
      (s) => s.latitude !== null && s.longitude !== null
    );
    let centroidLat: number | null = null;
    let centroidLon: number | null = null;
    if (validSpatials.length > 0) {
      centroidLat = Number(
        (
          validSpatials.reduce((acc, s) => acc + (s.latitude ?? 0), 0) /
          validSpatials.length
        ).toFixed(6)
      );
      centroidLon = Number(
        (
          validSpatials.reduce((acc, s) => acc + (s.longitude ?? 0), 0) /
          validSpatials.length
        ).toFixed(6)
      );
    } else if (zone.polygon.length > 0) {
      centroidLat = Number(
        (zone.polygon.reduce((acc, p) => acc + p[0], 0) / zone.polygon.length).toFixed(6)
      );
      centroidLon = Number(
        (zone.polygon.reduce((acc, p) => acc + p[1], 0) / zone.polygon.length).toFixed(6)
      );
    }

    return {
      zone_id: zone.id,
      zone_name: zone.name,
      priority_score: priorityScore,
      classification: classifyPriorityScore(priorityScore),
      urgency_score: urgencyScore,
      operational_feasibility: operationalFeasibility,
      factor_contributions: {
        damage_severity: Number((damageFactor * 100).toFixed(1)),
        urgency_of_needs: Number((urgencyFactor * 100).toFixed(1)),
        population_vulnerability: Number((vulnerabilityFactor * 100).toFixed(1)),
        critical_infrastructure_impact: Number((infraFactor * 100).toFixed(1)),
        accessibility_constraint: Number((accessibilityConstraint * 100).toFixed(1)),
      },
      evidence_summary: `${zoneDetections.length} detection(s) (${peopleCount} person, ${vehicleCount} vehicle, ${blockageCount} blockage). ${zone.description}`,
      evidence_sources: zoneDetections.map((d) => `${d.detection_id} (${d.sensor_modality})`),
      missing_information: missingInfo,
      uncertainty_notes:
        'Priority score blends observed remote sensing indicators and supplied vulnerability index; no casualty counts are fabricated.',
      requires_human_review: true,
      centroid_lat: centroidLat,
      centroid_lon: centroidLon,
    };
  });

  // Deterministic multi-level tie-breaking: priority_score -> urgency_score -> damage_severity -> zone_id
  rawScoredZones.sort((a, b) => {
    if (b.priority_score !== a.priority_score) return b.priority_score - a.priority_score;
    if (b.urgency_score !== a.urgency_score) return b.urgency_score - a.urgency_score;
    if (b.factor_contributions.damage_severity !== a.factor_contributions.damage_severity) {
      return b.factor_contributions.damage_severity - a.factor_contributions.damage_severity;
    }
    return a.zone_id.localeCompare(b.zone_id);
  });

  const priorityZones: PriorityZone[] = rawScoredZones.map((z, idx) => ({
    ...z,
    priority_rank: idx + 1,
  }));

  const criticalCount = priorityZones.filter((z) => z.classification === 'Critical').length;
  const highCount = priorityZones.filter((z) => z.classification === 'High').length;

  const duration = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  return {
    priorityZones,
    trace: {
      agent_id: 'agent-4',
      agent_name: 'Agent 4 · Rescue Prioritisation',
      status: 'completed',
      progress_percent: 100,
      duration_ms: duration,
      input_references: [
        `agent-2:${input.damageAssessments.length}`,
        `agent-3:${input.spatialAssessments.length}`,
        `zones:${zonesToEvaluate.length}`,
      ],
      input_summary: `${input.damageAssessments.length} damage assessments + ${input.spatialAssessments.length} spatial evaluations across ${priorityZones.length} zones.`,
      output_summary: `Ranked ${priorityZones.length} zones (${criticalCount} Critical, ${highCount} High) with urgency decoupled from route feasibility.`,
      evidence_references: priorityZones.map(
        (z) => `${z.zone_id}:#${z.priority_rank}(${z.priority_score})`
      ),
      decision_rationale:
        'Applied transparent normalized weighted index (Damage 30%, Urgency 25%, Vulnerability 20%, Critical Infra 15%, Accessibility 10%) with deterministic multi-level tie-breaking.',
      data_provenance: input.provenance,
      error_message: null,
    },
  };
}
