import { SERVER_SECURITY_CONFIG } from '../config/constants';
import type {
  AgentTraceEntry,
  DataProvenance,
  OperationMode,
  RawDetection,
  ScenarioDataset,
  SensorModality,
} from '../types/domain';
import { validateAiVisionResponse, validateBoundingBox, validateIsoTimestamp } from '../validation/security';

export interface Agent1Input {
  scenario: ScenarioDataset;
  mode: OperationMode;
  uploadedDetections?: RawDetection[] | null;
  uploadedImageBase64?: string | null;
  uploadedImageMimeType?: string | null;
  uploadedImageDimensions?: { width: number; height: number } | null;
  selectedModality?: SensorModality;
  userConsentedToExternalAi?: boolean;
  signal?: AbortSignal;
}

export interface Agent1Output {
  detections: RawDetection[];
  provenance: DataProvenance;
  commanderBriefingHints: string[];
  telemetryCaveats: string[];
  trace: AgentTraceEntry;
}

function createCombinedSignal(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new DOMException('Agent 1 execution cancelled.', 'AbortError'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Vision API request timed out after ${timeoutMs} ms.`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function runAgent1ImageInterpretation(
  input: Agent1Input
): Promise<Agent1Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 1 execution cancelled.', 'AbortError');
  }

  // Live Analysis Mode with uploaded image + explicit user consent calls server-side Gemini proxy
  if (input.mode === 'live' && input.uploadedImageBase64 && input.uploadedImageMimeType) {
    if (!input.userConsentedToExternalAi) {
      throw new Error(
        'Live Gemini analysis requires explicit user confirmation before sending uploaded imagery to the server-side Gemini service.'
      );
    }
    const width = input.uploadedImageDimensions?.width ?? input.scenario.imageWidth;
    const height = input.uploadedImageDimensions?.height ?? input.scenario.imageHeight;
    const modality = input.selectedModality ?? 'Optical';

    const combined = createCombinedSignal(input.signal, SERVER_SECURITY_CONFIG.CLIENT_FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch('/api/analyze/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: combined.signal,
        body: JSON.stringify({
          imageBase64: input.uploadedImageBase64,
          mimeType: input.uploadedImageMimeType,
          imageWidth: width,
          imageHeight: height,
          sensorModality: modality,
          scenarioName: input.scenario.name,
          timestamp: new Date().toISOString(),
          userConsent: true,
        }),
      });
    } catch (err) {
      if (combined.didTimeout()) {
        throw new Error(
          `Server-side Gemini analysis timed out after ${SERVER_SECURITY_CONFIG.CLIENT_FETCH_TIMEOUT_MS / 1000}s.`,
          { cause: err }
        );
      }
      if (input.signal?.aborted) {
        throw new DOMException('Agent 1 execution cancelled.', 'AbortError');
      }
      throw err instanceof Error
        ? err
        : new Error('Failed to reach server-side Gemini vision proxy.', { cause: err });
    } finally {
      combined.cleanup();
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof payload.error === 'string'
          ? payload.error
          : `Server-side Gemini analysis failed with HTTP ${res.status}.`
      );
    }

    const validated = validateAiVisionResponse(payload, width, height);
    if (!validated.ok) {
      throw new Error(validated.error);
    }

    const nowIso = new Date().toISOString();
    const detections: RawDetection[] = validated.data.detections.map((d) => ({
      detection_id: d.detection_id,
      object_class: d.object_class,
      bounding_box: d.bounding_box,
      confidence: d.confidence,
      image_width: width,
      image_height: height,
      sensor_modality: modality,
      timestamp: nowIso,
      visual_evidence: d.visual_evidence,
      uncertainty_indicators: d.uncertainty_indicators,
      zone_id: input.scenario.populationZones[0]?.id ?? 'zone-uploaded',
      pre_damage_hint: d.damage_severity,
    }));

    const duration = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
    );

    return {
      detections,
      provenance: 'Live Gemini Multimodal Analysis',
      commanderBriefingHints: validated.data.commander_briefing,
      telemetryCaveats: validated.data.telemetry_caveats,
      trace: {
        agent_id: 'agent-1',
        agent_name: 'Agent 1 · Image Interpretation',
        status: 'completed',
        progress_percent: 100,
        duration_ms: duration,
        input_references: [
          `image:${input.uploadedImageMimeType}:${width}x${height}`,
          `modality:${modality}`,
          `scenario:${input.scenario.id}`,
        ],
        input_summary: `Uploaded ${modality} image (${width}×${height} px) analyzed via server-side Gemini multimodal route.`,
        output_summary: `Validated ${detections.length} structured detections within image boundaries.`,
        evidence_references: detections.map((d) => d.detection_id),
        decision_rationale:
          'Identified visible person, vehicle, building, and road_blockage features without inferring identity or medical status.',
        data_provenance: 'Live Gemini Multimodal Analysis',
        error_message: null,
      },
    };
  }

  // If Live Analysis Mode is chosen without uploaded image, fail explicitly rather than silently falling back
  if (input.mode === 'live' && !input.uploadedImageBase64 && (!input.uploadedDetections || input.uploadedDetections.length === 0)) {
    throw new Error(
      'Live Analysis Mode requires an uploaded image or detection telemetry file. Upload imagery in Vision Intelligence or switch to Demonstration Mode.'
    );
  }

  // Deterministic Local / Demonstration / Uploaded Telemetry Path
  const sourceDetections =
    input.uploadedDetections ?? input.scenario.rawDetections;

  const provenance: DataProvenance =
    input.uploadedDetections
      ? 'User Uploaded Telemetry'
      : 'Synthetic Demonstration Fixture';

  const validatedDetections: RawDetection[] = [];
  for (const det of sourceDetections) {
    const bboxCheck = validateBoundingBox(det.bounding_box, det.image_width, det.image_height);
    if (!bboxCheck.valid || !bboxCheck.clamped) {
      continue;
    }
    validatedDetections.push({
      ...det,
      bounding_box: bboxCheck.clamped,
      timestamp: validateIsoTimestamp(det.timestamp) ? det.timestamp : new Date().toISOString(),
      confidence:
        det.confidence !== null && Number.isFinite(det.confidence)
          ? Math.max(0, Math.min(1, Number(det.confidence.toFixed(3))))
          : null,
    });
  }

  const modalitiesSeen = Array.from(new Set(validatedDetections.map((d) => d.sensor_modality)));
  const duration = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  return {
    detections: validatedDetections,
    provenance,
    commanderBriefingHints: [],
    telemetryCaveats: [
      provenance === 'Synthetic Demonstration Fixture'
        ? 'Demonstration Mode active: detections originate from synthetic scenario fixtures, not live satellite downlinks.'
        : 'User-uploaded detection telemetry validated locally without external AI transmission.',
    ],
    trace: {
      agent_id: 'agent-1',
      agent_name: 'Agent 1 · Image Interpretation',
      status: 'completed',
      progress_percent: 100,
      duration_ms: duration,
      input_references: [
        `scenario:${input.scenario.id}`,
        provenance === 'User Uploaded Telemetry' ? 'source:uploaded-telemetry' : 'source:scenario-fixture',
      ],
      input_summary: `${input.scenario.name} (${modalitiesSeen.join(', ') || 'Optical'} feeds, ${input.scenario.imageWidth}×${input.scenario.imageHeight} px).`,
      output_summary: `Validated ${validatedDetections.length} object detections across ${modalitiesSeen.length} sensor modalities.`,
      evidence_references: validatedDetections.map((d) => d.detection_id),
      decision_rationale:
        'Normalized bounding boxes against sensor frame dimensions; preserved modality tags and explicit uncertainty indicators.',
      data_provenance: provenance,
      error_message: null,
    },
  };
}
