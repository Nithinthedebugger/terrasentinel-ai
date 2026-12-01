import { SCORING_CONFIG } from '../config/constants';
import type {
  AgentTraceEntry,
  DamageAssessment,
  DamageSeverity,
  DataProvenance,
  RawDetection,
  ScenarioDataset,
} from '../types/domain';

export interface Agent2Input {
  detections: RawDetection[];
  scenario: ScenarioDataset;
  provenance: DataProvenance;
  signal?: AbortSignal;
}

export interface Agent2Output {
  assessments: DamageAssessment[];
  trace: AgentTraceEntry;
}

function classifyDamage(det: RawDetection, scenario: ScenarioDataset): DamageAssessment {
  const hint = det.pre_damage_hint;
  const isLowConfidence =
    det.confidence !== null && det.confidence < SCORING_CONFIG.LOW_CONFIDENCE_UNKNOWN_THRESHOLD;

  let severity: DamageSeverity = hint ?? 'Unknown';

  if (!hint) {
    if (isLowConfidence) {
      severity = 'Unknown';
    } else if (det.object_class === 'road_blockage') {
      severity = 'Major';
    } else if (det.object_class === 'building') {
      severity = det.sensor_modality === 'SAR' ? 'Major' : 'Unknown';
    } else {
      severity = 'Unknown';
    }
  }

  const modalityNote =
    det.sensor_modality === 'SAR'
      ? 'SAR backscatter/coherence anomaly'
      : det.sensor_modality === 'Hyperspectral'
      ? 'Hyperspectral moisture/mineral index shift'
      : det.sensor_modality === 'UAV'
      ? 'Low-altitude UAV oblique/nadir visual comparison'
      : 'Optical pre/post orthophoto comparison';

  const observableChanges =
    severity === 'Destroyed'
      ? `${modalityNote}: severe structural collapse or complete corridor obstruction relative to pre-event baseline (${scenario.preDisasterNote.slice(0, 90)}...).`
      : severity === 'Major'
      ? `${modalityNote}: significant inundation, structural disruption, or debris encroachment observed compared to baseline.`
      : severity === 'Minor'
      ? `${modalityNote}: localized surface impact or stranded asset near hazard margin; primary envelope appears standing.`
      : severity === 'Intact'
      ? `${modalityNote}: no visible structural deformation observed in current pass.`
      : `${modalityNote}: insufficient visual contrast, low detection confidence, or missing pre-disaster reference to establish damage grade.`;

  const extraUncertainty =
    isLowConfidence && !hint
      ? ['Low detection confidence (<0.45): classified as Unknown pending human inspection.']
      : [];

  const uncertaintyNotes = [
    ...det.uncertainty_indicators,
    ...extraUncertainty,
    'Remote visual classification is not a certified structural engineering inspection.',
  ].join(' ');

  return {
    detection_id: det.detection_id,
    damage_severity: severity,
    observable_changes: observableChanges,
    evidence_summary: `${det.visual_evidence} (${det.sensor_modality}, ${det.timestamp})`,
    uncertainty_notes: uncertaintyNotes,
    requires_human_review:
      severity !== 'Intact' ||
      det.confidence === null ||
      det.confidence < SCORING_CONFIG.HUMAN_REVIEW_CONFIDENCE_THRESHOLD,
  };
}

export async function runAgent2DamageAnalysis(input: Agent2Input): Promise<Agent2Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 2 execution cancelled.', 'AbortError');
  }
  if (!Array.isArray(input.detections)) {
    throw new Error('Agent 2 requires a validated detections array from Agent 1.');
  }

  const assessments = input.detections.map((det) => classifyDamage(det, input.scenario));

  const counts = assessments.reduce(
    (acc, a) => {
      acc[a.damage_severity] = (acc[a.damage_severity] || 0) + 1;
      return acc;
    },
    {} as Record<DamageSeverity, number>
  );

  const duration = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  const outputSummary =
    assessments.length === 0
      ? 'Empty detection dataset: 0 detections observed; graded 0 assets.'
      : `Graded ${assessments.length} assets: ${counts.Destroyed || 0} Destroyed, ${counts.Major || 0} Major, ${counts.Minor || 0} Minor, ${counts.Intact || 0} Intact, ${counts.Unknown || 0} Unknown.`;

  return {
    assessments,
    trace: {
      agent_id: 'agent-2',
      agent_name: 'Agent 2 · Damage Analysis',
      status: 'completed',
      progress_percent: 100,
      duration_ms: duration,
      input_references:
        input.detections.length > 0
          ? input.detections.map((d) => `agent-1:${d.detection_id}`)
          : ['agent-1:empty-dataset'],
      input_summary: `Consumed ${input.detections.length} validated detections from Agent 1 plus pre/post baseline metadata.`,
      output_summary: outputSummary,
      evidence_references:
        assessments.length > 0
          ? assessments.map((a) => `${a.detection_id}:${a.damage_severity}`)
          : ['empty-dataset'],
      decision_rationale:
        assessments.length === 0
          ? 'Empty detection dataset processed cleanly without fabricating synthetic damage records.'
          : 'Cross-referenced sensor-specific pre/post cues; classified low-confidence items without baseline hint as Unknown and flagged non-intact structures for human review.',
      data_provenance: input.provenance,
      error_message: null,
    },
  };
}
