import { runAgent1ImageInterpretation, type Agent1Input } from './agent1ImageInterpretation';
import { runAgent2DamageAnalysis } from './agent2DamageAnalysis';
import { runAgent3SpatialReasoning } from './agent3SpatialReasoning';
import { runAgent4Prioritisation, type PriorityWeights } from './agent4Prioritisation';
import { runAgent5ResponsePlanning } from './agent5ResponsePlanning';
import { buildGeoJsonFeatureCollection } from '../exporters/exportGenerators';
import type {
  AgentExecutionResult,
  AgentTraceEntry,
  CameraIntrinsics,
  CombinedDetectionRecord,
  DataProvenance,
  GnssPose,
  OperationMode,
  RawDetection,
  ResourceInventory,
  ScenarioDataset,
  SensorModality,
  StructuredPipelineOutput,
} from '../types/domain';

export interface PipelineRunOptions {
  scenario: ScenarioDataset;
  mode: OperationMode;
  uploadedDetections?: RawDetection[] | null;
  uploadedImageBase64?: string | null;
  uploadedImageMimeType?: string | null;
  uploadedImageDimensions?: { width: number; height: number } | null;
  selectedModality?: SensorModality;
  userConsentedToExternalAi?: boolean;
  intrinsicsOverride?: CameraIntrinsics | null;
  poseOverride?: GnssPose | null;
  inventoryOverride?: ResourceInventory;
  priorityWeights?: PriorityWeights;
  signal?: AbortSignal;
  onStageUpdate?: (trace: AgentTraceEntry[]) => void;
}

const AGENT_LABELS: Array<{ id: AgentTraceEntry['agent_id']; name: string }> = [
  { id: 'agent-1', name: 'Agent 1 · Image Interpretation' },
  { id: 'agent-2', name: 'Agent 2 · Damage Analysis' },
  { id: 'agent-3', name: 'Agent 3 · Spatial Reasoning & Georeferencing' },
  { id: 'agent-4', name: 'Agent 4 · Rescue Prioritisation' },
  { id: 'agent-5', name: 'Agent 5 · Emergency Response Planning' },
];

export function createInitialTrace(provenance: DataProvenance = 'Synthetic Demonstration Fixture'): AgentTraceEntry[] {
  return AGENT_LABELS.map((a) => ({
    agent_id: a.id,
    agent_name: a.name,
    status: 'pending',
    progress_percent: 0,
    duration_ms: 0,
    input_references: [],
    input_summary: 'Awaiting upstream stage execution.',
    output_summary: 'Pending.',
    evidence_references: [],
    decision_rationale: 'Not yet executed.',
    data_provenance: provenance,
    error_message: null,
  }));
}

let activeExecutionLock = false;

export function isPipelineLocked(): boolean {
  return activeExecutionLock;
}

export async function runSequentialIntelligencePipeline(
  options: PipelineRunOptions
): Promise<StructuredPipelineOutput> {
  if (activeExecutionLock) {
    throw new Error('Duplicate execution prevented: an intelligence pipeline run is already in progress.');
  }
  activeExecutionLock = true;

  const executionId = `EXEC-${Date.now().toString(36).toUpperCase()}`;
  const defaultProvenance: DataProvenance =
    options.mode === 'live' ? 'Live Gemini Multimodal Analysis' : 'Synthetic Demonstration Fixture';
  const trace = createInitialTrace(defaultProvenance);

  const emitTrace = () => {
    options.onStageUpdate?.([...trace]);
  };

  const failDownstream = (failedIndex: number, errorMsg: string, isCancelled: boolean) => {
    for (let i = failedIndex; i < trace.length; i++) {
      if (i === failedIndex) {
        trace[i] = {
          ...trace[i],
          status: isCancelled ? 'cancelled' : 'failed',
          progress_percent: 0,
          output_summary: isCancelled ? 'Execution cancelled by operator.' : 'Stage failed.',
          error_message: errorMsg,
        };
      } else {
        trace[i] = {
          ...trace[i],
          status: isCancelled ? 'cancelled' : 'failed',
          progress_percent: 0,
          output_summary: `Blocked due to upstream ${isCancelled ? 'cancellation' : 'failure'} at ${trace[failedIndex].agent_name}.`,
          error_message: `Upstream dependency ${trace[failedIndex].agent_name} did not produce validated output.`,
        };
      }
    }
    emitTrace();
  };

  try {
    // Stage 1: Agent 1 — Image Interpretation
    trace[0] = { ...trace[0], status: 'running', progress_percent: 35 };
    emitTrace();
    const a1Input: Agent1Input = {
      scenario: options.scenario,
      mode: options.mode,
      uploadedDetections: options.uploadedDetections,
      uploadedImageBase64: options.uploadedImageBase64,
      uploadedImageMimeType: options.uploadedImageMimeType,
      uploadedImageDimensions: options.uploadedImageDimensions,
      selectedModality: options.selectedModality,
      userConsentedToExternalAi: options.userConsentedToExternalAi,
      signal: options.signal,
    };

    let a1Out;
    try {
      a1Out = await runAgent1ImageInterpretation(a1Input);
      trace[0] = a1Out.trace;
      emitTrace();
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Agent 1 failed.';
      failDownstream(0, msg, cancelled);
      throw err;
    }

    // Stage 2: Agent 2 — Damage Analysis
    trace[1] = { ...trace[1], status: 'running', progress_percent: 45, data_provenance: a1Out.provenance };
    emitTrace();
    let a2Out;
    try {
      a2Out = await runAgent2DamageAnalysis({
        detections: a1Out.detections,
        scenario: options.scenario,
        provenance: a1Out.provenance,
        signal: options.signal,
      });
      trace[1] = a2Out.trace;
      emitTrace();
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Agent 2 failed.';
      failDownstream(1, msg, cancelled);
      throw err;
    }

    // Stage 3: Agent 3 — Spatial Reasoning & Georeferencing
    trace[2] = { ...trace[2], status: 'running', progress_percent: 50 };
    emitTrace();
    let a3Out;
    try {
      a3Out = await runAgent3SpatialReasoning({
        detections: a1Out.detections,
        damageAssessments: a2Out.assessments,
        scenario: options.scenario,
        intrinsicsOverride: options.intrinsicsOverride,
        poseOverride: options.poseOverride,
        provenance: a1Out.provenance,
        signal: options.signal,
      });
      trace[2] = a3Out.trace;
      emitTrace();
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Agent 3 failed.';
      failDownstream(2, msg, cancelled);
      throw err;
    }

    // Stage 4: Agent 4 — Prioritisation
    trace[3] = { ...trace[3], status: 'running', progress_percent: 55 };
    emitTrace();
    let a4Out;
    try {
      a4Out = await runAgent4Prioritisation({
        detections: a1Out.detections,
        damageAssessments: a2Out.assessments,
        spatialAssessments: a3Out.spatialAssessments,
        scenario: options.scenario,
        provenance: a1Out.provenance,
        weights: options.priorityWeights,
        signal: options.signal,
      });
      trace[3] = a4Out.trace;
      emitTrace();
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Agent 4 failed.';
      failDownstream(3, msg, cancelled);
      throw err;
    }

    // Stage 5: Agent 5 — Emergency Response Planning
    trace[4] = { ...trace[4], status: 'running', progress_percent: 65 };
    emitTrace();
    let a5Out;
    try {
      a5Out = await runAgent5ResponsePlanning({
        priorityZones: a4Out.priorityZones,
        spatialAssessments: a3Out.spatialAssessments,
        scenario: options.scenario,
        inventoryOverride: options.inventoryOverride,
        provenance: a1Out.provenance,
        signal: options.signal,
      });
      trace[4] = a5Out.trace;
      emitTrace();
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Agent 5 failed.';
      failDownstream(4, msg, cancelled);
      throw err;
    }

    // Build combined detection records & validate upstream handoff completeness explicitly
    const damageMap = new Map(a2Out.assessments.map((d) => [d.detection_id, d]));
    const spatialMap = new Map(a3Out.spatialAssessments.map((s) => [s.detection_id, s]));
    const zoneMap = new Map(a4Out.priorityZones.map((z) => [z.zone_id, z]));
    const fallbackZone = a4Out.priorityZones[0];

    const detections: CombinedDetectionRecord[] = a1Out.detections.map((det) => {
      const dmg = damageMap.get(det.detection_id);
      const spa = spatialMap.get(det.detection_id);
      if (!dmg) {
        throw new Error(`Upstream handoff incomplete: Agent 2 missing damage assessment for ${det.detection_id}.`);
      }
      if (!spa) {
        throw new Error(`Upstream handoff incomplete: Agent 3 missing spatial assessment for ${det.detection_id}.`);
      }
      const zone = (det.zone_id ? zoneMap.get(det.zone_id) : undefined) ?? fallbackZone;

      const recommendedAction =
        det.object_class === 'person'
          ? 'Verify dry/boat egress and dispatch rescue team after human confirmation.'
          : det.object_class === 'road_blockage'
          ? 'Route emergency vehicles via alternate open corridor; assign engineering clearance assessment.'
          : dmg.damage_severity === 'Destroyed' || dmg.damage_severity === 'Major'
          ? 'Prioritize structural triage and USAR verification; human engineering review required.'
          : 'Monitor asset status in next reconnaissance pass.';

      return {
        detection_id: det.detection_id,
        object_class: det.object_class,
        bounding_box: det.bounding_box,
        latitude: spa.latitude,
        longitude: spa.longitude,
        damage_severity: dmg.damage_severity,
        confidence: det.confidence,
        priority_rank: zone?.priority_rank ?? null,
        priority_score: zone?.priority_score ?? null,
        telemetry_status: spa.telemetry_status,
        recommended_action: recommendedAction,
        timestamp: det.timestamp,
        sensor_modality: det.sensor_modality,
        data_provenance: a1Out.provenance,
        uncertainty_notes: dmg.uncertainty_notes,
        requires_human_review: dmg.requires_human_review,
        visual_evidence: det.visual_evidence,
        observable_changes: dmg.observable_changes,
        nearest_hospital_distance_m: spa.nearest_hospital_distance_m,
        nearest_shelter_distance_m: spa.nearest_shelter_distance_m,
        zone_id: zone?.zone_id ?? 'unassigned',
      };
    });

    const topZone = a4Out.priorityZones[0];
    const blockedRoadCount = options.scenario.roadSegments.filter((r) => r.status === 'blocked').length;
    const unknownRoadCount = options.scenario.roadSegments.filter((r) => r.status === 'unknown').length;
    const missingCoordCount = detections.filter((d) => d.latitude === null || d.longitude === null).length;

    const commanderBriefing: string[] = [
      ...a1Out.commanderBriefingHints,
      `Observed ${detections.length} validated assets across ${options.scenario.name} (${detections.filter((d) => d.damage_severity === 'Destroyed' || d.damage_severity === 'Major').length} Major/Destroyed).`,
      topZone
        ? `Highest priority zone: ${topZone.zone_name} (Rank #1, score ${topZone.priority_score}/100, feasibility: ${topZone.operational_feasibility}).`
        : 'No priority zones scored.',
      `Corridor status: ${blockedRoadCount} blocked segment(s) excluded from routing; ${unknownRoadCount} segment(s) flagged as unverified/unknown.`,
      `Resource plan allocates ${a5Out.plan.utilization_percent}% of primary response units with ${a5Out.plan.unmet_needs_summary.length} unmet need alert(s). All allocations require human approval.`,
    ].slice(0, 6);

    const telemetryCaveats = [
      ...a1Out.telemetryCaveats,
      a3Out.benchmark.caveat,
      missingCoordCount > 0
        ? `${missingCoordCount} detection(s) carry null coordinates due to missing or invalid GNSS/camera telemetry.`
        : 'All detections projected with deterministic pinhole math; positional error depends on DEM/flat-ground assumption.',
    ];

    const warnings: string[] = [
      'Advisory decision-support output only; not connected to live emergency dispatch services.',
      'Visual damage classifications do not replace certified on-site structural engineering inspection.',
    ];
    if (a5Out.plan.inaccessible_zones.length > 0) {
      warnings.push(
        `Inaccessible zones detected (${a5Out.plan.inaccessible_zones.join(', ')}) — no verified feasible ground route.`
      );
    }

    const geojson = buildGeoJsonFeatureCollection(detections);

    return {
      execution_id: executionId,
      scenario_name: options.scenario.name,
      data_provenance: a1Out.provenance,
      commander_briefing: commanderBriefing,
      agent_trace: trace,
      detections,
      priority_zones: a4Out.priorityZones,
      resource_deployment_plan: a5Out.plan,
      georeferencing_accuracy: a3Out.benchmark,
      telemetry_caveats: telemetryCaveats,
      warnings,
      geojson,
    };
  } finally {
    activeExecutionLock = false;
  }
}

export async function runPipelineWithResult(
  options: PipelineRunOptions
): Promise<AgentExecutionResult<StructuredPipelineOutput>> {
  const capturedTrace: AgentTraceEntry[] = [];
  try {
    const data = await runSequentialIntelligencePipeline({
      ...options,
      onStageUpdate: (trace) => {
        capturedTrace.splice(0, capturedTrace.length, ...trace);
        options.onStageUpdate?.(trace);
      },
    });
    return {
      status: 'completed',
      execution_id: data.execution_id,
      data,
      trace: data.agent_trace,
    };
  } catch (err) {
    const cancelled = err instanceof DOMException && err.name === 'AbortError';
    const failedEntry =
      capturedTrace.find((t) => t.status === (cancelled ? 'cancelled' : 'failed')) ??
      capturedTrace[0];
    const agentId = failedEntry?.agent_id ?? 'agent-1';
    if (cancelled) {
      return {
        status: 'cancelled',
        execution_id: `EXEC-CANCEL-${Date.now().toString(36).toUpperCase()}`,
        cancelled_agent_id: agentId,
        reason: err instanceof Error ? err.message : 'Execution cancelled by operator.',
        trace: capturedTrace,
      };
    }
    return {
      status: 'failed',
      execution_id: `EXEC-FAIL-${Date.now().toString(36).toUpperCase()}`,
      failed_agent_id: agentId,
      error: err instanceof Error ? err.message : 'Pipeline execution failed.',
      trace: capturedTrace,
    };
  }
}
