import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PRIORITY_WEIGHTS,
  type PriorityWeights,
} from '../agents/agent4Prioritisation';
import {
  createInitialTrace,
  runSequentialIntelligencePipeline,
} from '../agents/orchestrator';
import { getScenarioById } from '../data/scenarios';
import {
  getDefaultDigitalTwinParams,
  runDigitalTwinSimulation,
} from '../planning/digitalTwin';
import {
  ingestUploadedFile,
  type ParsedImageUpload,
  type ParsedVideoUpload,
} from '../services/ingestionService';
import type {
  AgentTraceEntry,
  AppSectionId,
  CameraIntrinsics,
  DigitalTwinComparison,
  DigitalTwinParams,
  GnssPose,
  OperationMode,
  RawDetection,
  ResourceAllocationItem,
  ScenarioDataset,
  SensorModality,
  StructuredPipelineOutput,
} from '../types/domain';
import { logEvent } from '../utils/logger';

export interface UploadedMediaState {
  image: ParsedImageUpload | null;
  preDisasterImage: ParsedImageUpload | null;
  video: ParsedVideoUpload | null;
  activeVideoFrameIdx: number;
}

export function useTerraSentinelState() {
  const [activeSection, setActiveSection] = useState<AppSectionId>('command-centre');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [scenarioId, setScenarioIdState] = useState<ScenarioDataset['id']>('scenario-a');
  const [mode, setMode] = useState<OperationMode>('demonstration');
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState<boolean | null>(null);

  const scenario = useMemo(() => getScenarioById(scenarioId), [scenarioId]);

  const [pipelineOutput, setPipelineOutput] = useState<StructuredPipelineOutput | null>(null);
  const [agentTrace, setAgentTrace] = useState<AgentTraceEntry[]>(() =>
    createInitialTrace('Synthetic Demonstration Fixture')
  );
  const [isRunning, setIsRunning] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>(
    'TerraSentinel AI ready in Demonstration Mode.'
  );

  // Uploaded multimodal state
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaState>({
    image: null,
    preDisasterImage: null,
    video: null,
    activeVideoFrameIdx: 0,
  });
  const [uploadedDetections, setUploadedDetections] = useState<RawDetection[] | null>(null);
  const [intrinsicsOverride, setIntrinsicsOverride] = useState<CameraIntrinsics | null | undefined>(
    undefined
  );
  const [poseOverride, setPoseOverride] = useState<GnssPose | null | undefined>(undefined);
  const [uploadedGeoPoints, setUploadedGeoPoints] = useState<
    Array<{ id: string; label: string; lat: number; lon: number }>
  >([]);
  const [selectedModality, setSelectedModality] = useState<SensorModality>('Optical');
  const [userConsentedToExternalAi, setUserConsentedToExternalAi] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);
  const [isExtractingMedia, setIsExtractingMedia] = useState(false);

  // Configurable processing efficiency settings
  const [videoIntervalSec, setVideoIntervalSec] = useState(1.5);
  const [maxVideoFrames, setMaxVideoFrames] = useState(5);
  const [maxImageDimension, setMaxImageDimension] = useState(1280);
  const [enableOnlineTiles, setEnableOnlineTiles] = useState(false);

  // Shared UI selection state (synchronized across Map, Table, Vision Lab)
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  // Simulated allocation approval overrides
  const [approvalOverrides, setApprovalOverrides] = useState<
    Record<string, ResourceAllocationItem['approval_status']>
  >({});

  // Priority scoring weights
  const [priorityWeights, setPriorityWeights] = useState<PriorityWeights>(DEFAULT_PRIORITY_WEIGHTS);

  // Digital Twin state
  const [digitalTwinParams, setDigitalTwinParams] = useState<DigitalTwinParams>(() =>
    getDefaultDigitalTwinParams(scenario)
  );
  const [digitalTwinComparison, setDigitalTwinComparison] =
    useState<DigitalTwinComparison | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const lastRunPromiseRef = useRef<Promise<unknown>>(Promise.resolve());

  // Check backend Gemini availability quietly on mount
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setServerGeminiConfigured(Boolean(data.geminiConfigured));
        }
      })
      .catch(() => {
        if (active) setServerGeminiConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const setScenarioId = useCallback((nextId: ScenarioDataset['id']) => {
    const nextScenario = getScenarioById(nextId);
    setScenarioIdState(nextId);
    setApprovalOverrides({});
    setUploadedDetections(null);
    setIntrinsicsOverride(undefined);
    setPoseOverride(undefined);
    setUploadedGeoPoints([]);
    setUploadedMedia({ image: null, preDisasterImage: null, video: null, activeVideoFrameIdx: 0 });
    setUploadStatusMsg(null);
    setUploadErrorMsg(null);
    setDigitalTwinParams(getDefaultDigitalTwinParams(nextScenario));
  }, []);

  const executePipeline = useCallback(
    async (overrideMode?: OperationMode, targetScenario?: ScenarioDataset) => {
      const activeScenario = targetScenario ?? scenario;
      const activeMode = overrideMode ?? mode;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsRunning(true);
      setPipelineError(null);
      setLiveAnnouncement(`Running 5-agent intelligence pipeline for ${activeScenario.name}.`);

      const activeFrame =
        uploadedMedia.video && uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
          ? uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
          : null;

      const imageBase64 = uploadedMedia.image?.base64 ?? activeFrame?.base64 ?? null;
      const imageMime = uploadedMedia.image?.mimeType ?? (activeFrame ? 'image/jpeg' : null);
      const imageDims = uploadedMedia.image
        ? { width: uploadedMedia.image.width, height: uploadedMedia.image.height }
        : activeFrame
        ? { width: activeFrame.width, height: activeFrame.height }
        : null;

      try {
        await lastRunPromiseRef.current.catch(() => undefined);
        if (controller.signal.aborted) return;

        const runPromise = runSequentialIntelligencePipeline({
          scenario: activeScenario,
          mode: activeMode,
          uploadedDetections,
          uploadedImageBase64: imageBase64,
          uploadedImageMimeType: imageMime,
          uploadedImageDimensions: imageDims,
          selectedModality,
          userConsentedToExternalAi,
          intrinsicsOverride,
          poseOverride,
          priorityWeights,
          signal: controller.signal,
          onStageUpdate: (trace) => setAgentTrace(trace),
        });
        lastRunPromiseRef.current = runPromise;
        const result = await runPromise;
        setPipelineOutput(result);
        setAgentTrace(result.agent_trace);
        setSelectedDetectionId(result.detections[0]?.detection_id ?? null);
        setSelectedZoneId(result.priority_zones[0]?.zone_id ?? null);
        setLiveAnnouncement(
          `Pipeline completed for ${activeScenario.name}. ${result.detections.length} detections analyzed across 5 agents.`
        );
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          const msg = err instanceof Error ? err.message : 'Pipeline execution failed.';
          setPipelineError(msg);
          setLiveAnnouncement(`Pipeline halted: ${msg}`);
        }
      } finally {
        setIsRunning(false);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [
      scenario,
      mode,
      uploadedMedia,
      uploadedDetections,
      selectedModality,
      userConsentedToExternalAi,
      intrinsicsOverride,
      poseOverride,
      priorityWeights,
    ]
  );

  // Compute initial Demonstration Mode state on mount & scenario/weight switch (async only, no sync setState)
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const startInit = async () => {
      await lastRunPromiseRef.current.catch(() => undefined);
      if (cancelled || controller.signal.aborted) return;

      setIsRunning(true);
      setPipelineError(null);

      const runPromise = runSequentialIntelligencePipeline({
        scenario,
        mode: 'demonstration',
        priorityWeights,
        signal: controller.signal,
        onStageUpdate: (trace) => {
          if (!cancelled) setAgentTrace(trace);
        },
      });
      lastRunPromiseRef.current = runPromise;
      try {
        const res = await runPromise;
        if (cancelled) return;
        setPipelineOutput(res);
        setAgentTrace(res.agent_trace);
        setSelectedDetectionId(res.detections[0]?.detection_id ?? null);
        setSelectedZoneId(res.priority_zones[0]?.zone_id ?? null);
        setLiveAnnouncement(`Loaded ${scenario.name} in Demonstration Mode.`);
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === 'AbortError')) {
          setPipelineError(err instanceof Error ? err.message : 'Scenario load failed.');
        }
      } finally {
        if (!cancelled) setIsRunning(false);
      }
    };

    void startInit();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [scenario, priorityWeights]);

  // Recompute Digital Twin asynchronously whenever baseline pipelineOutput or digitalTwinParams change
  useEffect(() => {
    if (!pipelineOutput) {
      return;
    }
    let active = true;
    const rawForTwin = uploadedDetections ?? scenario.rawDetections;
    const damageForTwin = pipelineOutput.detections.map((d) => ({
      detection_id: d.detection_id,
      damage_severity: d.damage_severity,
      observable_changes: d.observable_changes,
      evidence_summary: d.visual_evidence,
      uncertainty_notes: d.uncertainty_notes,
      requires_human_review: d.requires_human_review,
    }));
    const spatialForTwin = pipelineOutput.detections.map((d) => ({
      detection_id: d.detection_id,
      latitude: d.latitude,
      longitude: d.longitude,
      telemetry_status: d.telemetry_status,
      positional_uncertainty_meters: null,
      road_accessible: d.telemetry_status === 'valid' ? true : null,
      route_status: (d.telemetry_status === 'valid' ? 'verified_open' : 'no_verified_route') as
        | 'verified_open'
        | 'caution_unknown'
        | 'no_verified_route',
      nearest_hospital_name: null,
      nearest_hospital_distance_m: d.nearest_hospital_distance_m,
      nearest_shelter_name: null,
      nearest_shelter_distance_m: d.nearest_shelter_distance_m,
      critical_infrastructure_impact: 0.6,
      missing_geographic_info: [],
      route_path_coords: [],
    }));

    runDigitalTwinSimulation(
      scenario,
      rawForTwin,
      damageForTwin,
      spatialForTwin,
      pipelineOutput.priority_zones,
      pipelineOutput.resource_deployment_plan,
      digitalTwinParams
    )
      .then((cmp) => {
        if (active) setDigitalTwinComparison(cmp);
      })
      .catch((err) => {
        logEvent('error', 'digital-twin', 'Simulation recalculation failed.', {
          message: err instanceof Error ? err.message : 'unknown',
        });
      });

    return () => {
      active = false;
    };
  }, [pipelineOutput, digitalTwinParams, scenario, uploadedDetections]);

  const cancelPipeline = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setLiveAnnouncement('Pipeline execution cancelled by operator.');
    }
  }, []);

  const cancelMediaExtraction = useCallback(() => {
    if (uploadAbortControllerRef.current) {
      uploadAbortControllerRef.current.abort();
      setIsExtractingMedia(false);
      setUploadStatusMsg('Media frame extraction cancelled by operator.');
      setLiveAnnouncement('Media frame extraction cancelled.');
    }
  }, []);

  const handleFileUpload = useCallback(
    async (file: File) => {
      setUploadErrorMsg(null);
      setUploadStatusMsg(null);
      if (uploadAbortControllerRef.current) {
        uploadAbortControllerRef.current.abort();
      }
      const controller = new AbortController();
      uploadAbortControllerRef.current = controller;
      setIsExtractingMedia(true);

      try {
        const result = await ingestUploadedFile(file, {
          videoIntervalSec,
          maxVideoFrames,
          maxImageDimension,
          signal: controller.signal,
        });
        if (result.kind === 'image') {
          setUploadedMedia((prev) => ({
            ...prev,
            image: result,
            video: null,
            activeVideoFrameIdx: 0,
          }));
          setUploadStatusMsg(
            `Validated image "${result.fileName}" (${result.width}×${result.height} px, ${result.mimeType}, ${result.processingDurationMs} ms).`
          );
          setLiveAnnouncement(`Image ${result.fileName} validated and staged.`);
        } else if (result.kind === 'video') {
          setUploadedMedia((prev) => ({
            ...prev,
            image: null,
            video: result,
            activeVideoFrameIdx: 0,
          }));
          setSelectedModality('UAV');
          setUploadStatusMsg(
            `Sampled ${result.frames.length} frames from UAV video "${result.fileName}" in ${result.processingDurationMs} ms.`
          );
          setLiveAnnouncement(`Extracted ${result.frames.length} UAV frames.`);
        } else if (result.kind === 'telemetry-json') {
          if (result.intrinsics !== undefined) setIntrinsicsOverride(result.intrinsics);
          if (result.pose !== undefined) setPoseOverride(result.pose);
          if (result.detections) setUploadedDetections(result.detections);
          setUploadStatusMsg(
            `JSON telemetry validated${result.warnings.length ? ` (${result.warnings.length} note(s))` : ''}.`
          );
          setLiveAnnouncement('JSON telemetry validated.');
        } else if (result.kind === 'detections-csv') {
          setUploadedDetections(result.detections);
          setUploadStatusMsg(`Validated ${result.detections.length} CSV detection records.`);
          setLiveAnnouncement(`Imported ${result.detections.length} CSV detection records.`);
        } else if (result.kind === 'geojson') {
          setUploadedGeoPoints(result.points);
          setUploadStatusMsg(
            `Validated GeoJSON FeatureCollection (${result.featureCount} features, ${result.points.length} point markers).`
          );
          setLiveAnnouncement(`Imported ${result.points.length} GeoJSON point markers.`);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          const msg = err instanceof Error ? err.message : 'File validation failed.';
          setUploadErrorMsg(msg);
          setLiveAnnouncement(`Upload rejected: ${msg}`);
        }
      } finally {
        setIsExtractingMedia(false);
        if (uploadAbortControllerRef.current === controller) {
          uploadAbortControllerRef.current = null;
        }
      }
    },
    [videoIntervalSec, maxVideoFrames, maxImageDimension]
  );

  const handlePreDisasterUpload = useCallback(
    async (file: File) => {
      setUploadErrorMsg(null);
      try {
        const result = await ingestUploadedFile(file, {
          maxImageDimension,
        });
        if (result.kind !== 'image') {
          throw new Error('Pre-disaster baseline upload must be a JPEG, PNG, or WebP image.');
        }
        setUploadedMedia((prev) => ({ ...prev, preDisasterImage: result }));
        setUploadStatusMsg(
          `Staged pre-disaster reference image "${result.fileName}" (${result.width}×${result.height} px).`
        );
        setLiveAnnouncement(`Pre-disaster image ${result.fileName} loaded for comparison.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pre-disaster image validation failed.';
        setUploadErrorMsg(msg);
        setLiveAnnouncement(`Pre-disaster upload rejected: ${msg}`);
      }
    },
    [maxImageDimension]
  );

  const clearPreDisasterImage = useCallback(() => {
    setUploadedMedia((prev) => ({ ...prev, preDisasterImage: null }));
    setUploadStatusMsg('Cleared uploaded pre-disaster image; reverted to synthetic baseline comparison.');
  }, []);

  const clearUploadedOverrides = useCallback(() => {
    setUploadedMedia({ image: null, preDisasterImage: null, video: null, activeVideoFrameIdx: 0 });
    setUploadedDetections(null);
    setIntrinsicsOverride(undefined);
    setPoseOverride(undefined);
    setUploadedGeoPoints([]);
    setUploadStatusMsg('Cleared uploaded overrides; reverted to scenario dataset.');
    setUploadErrorMsg(null);
  }, []);

  const setAllocationApproval = useCallback(
    (allocationId: string, status: ResourceAllocationItem['approval_status']) => {
      setApprovalOverrides((prev) => ({ ...prev, [allocationId]: status }));
      setLiveAnnouncement(`Updated ${allocationId} status to ${status}.`);
    },
    []
  );

  const effectiveOutput = useMemo(() => {
    if (!pipelineOutput) return null;
    if (Object.keys(approvalOverrides).length === 0) return pipelineOutput;
    return {
      ...pipelineOutput,
      resource_deployment_plan: {
        ...pipelineOutput.resource_deployment_plan,
        allocations: pipelineOutput.resource_deployment_plan.allocations.map((a) => ({
          ...a,
          approval_status: approvalOverrides[a.allocation_id] ?? a.approval_status,
        })),
      },
    };
  }, [pipelineOutput, approvalOverrides]);

  const effectiveTwinComparison = pipelineOutput ? digitalTwinComparison : null;

  return {
    activeSection,
    setActiveSection,
    sidebarCollapsed,
    setSidebarCollapsed,
    scenarioId,
    setScenarioId,
    scenario,
    mode,
    setMode,
    serverGeminiConfigured,
    pipelineOutput: effectiveOutput,
    agentTrace,
    isRunning,
    pipelineError,
    liveAnnouncement,
    runPipeline: () => executePipeline(),
    cancelPipeline,
    uploadedMedia,
    setActiveVideoFrameIdx: (idx: number) =>
      setUploadedMedia((prev) => ({ ...prev, activeVideoFrameIdx: idx })),
    uploadedDetections,
    intrinsicsOverride,
    poseOverride,
    uploadedGeoPoints,
    selectedModality,
    setSelectedModality,
    userConsentedToExternalAi,
    setUserConsentedToExternalAi,
    uploadStatusMsg,
    uploadErrorMsg,
    isExtractingMedia,
    cancelMediaExtraction,
    handleFileUpload,
    handlePreDisasterUpload,
    clearPreDisasterImage,
    clearUploadedOverrides,
    videoIntervalSec,
    setVideoIntervalSec,
    maxVideoFrames,
    setMaxVideoFrames,
    maxImageDimension,
    setMaxImageDimension,
    enableOnlineTiles,
    setEnableOnlineTiles,
    selectedDetectionId,
    setSelectedDetectionId,
    selectedZoneId,
    setSelectedZoneId,
    setAllocationApproval,
    priorityWeights,
    setPriorityWeights,
    digitalTwinParams,
    setDigitalTwinParams,
    resetDigitalTwinParams: () => setDigitalTwinParams(getDefaultDigitalTwinParams(scenario)),
    digitalTwinComparison: effectiveTwinComparison,
  };
}
