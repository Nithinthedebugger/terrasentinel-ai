export type SensorModality = 'Optical' | 'SAR' | 'Hyperspectral' | 'UAV';

export type ObjectClass = 'person' | 'vehicle' | 'building' | 'road_blockage';

export type DamageSeverity = 'Intact' | 'Minor' | 'Major' | 'Destroyed' | 'Unknown';

export type PriorityClassification = 'Critical' | 'High' | 'Medium' | 'Low';

export type AgentStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export type OperationMode = 'demonstration' | 'live';

export type DataProvenance =
  | 'Synthetic Demonstration Fixture'
  | 'Live Gemini Multimodal Analysis'
  | 'User Uploaded Telemetry'
  | 'Deterministic Local Pipeline';

export type BoundingBox = [number, number, number, number]; // [x, y, width, height] in pixels

export interface CameraIntrinsics {
  focalLengthMm: number;
  sensorWidthMm: number;
  sensorHeightMm: number;
  imageWidth: number;
  imageHeight: number;
  principalPointX: number;
  principalPointY: number;
}

export interface CameraOrientation {
  yawDeg: number; // Clockwise from True North (0 = North, 90 = East)
  pitchDeg: number; // Relative to horizon (-90 = Nadir straight down, -45 = oblique down)
  rollDeg: number; // Rotation around optical axis
}

export interface GNSSTelemetry {
  latitude: number;
  longitude: number;
  altitudeAglMeters: number;
  timestamp: string;
}

export interface GnssPose extends GNSSTelemetry, CameraOrientation {}

export interface GeoreferencingCheckpoint {
  checkpointId: string;
  label: string;
  pixelX: number;
  pixelY: number;
  groundTruthLat: number;
  groundTruthLon: number;
  sourceNote: string;
}

export interface CheckpointErrorDetail {
  checkpointId: string;
  label: string;
  estimatedLat: number | null;
  estimatedLon: number | null;
  groundTruthLat: number;
  groundTruthLon: number;
  errorMeters: number | null;
  valid: boolean;
  reason?: string;
}

export interface GeoreferencingBenchmarkResult {
  benchmarkType: 'Synthetic Independent Reference Benchmark' | 'User Telemetry Benchmark';
  targetAccuracyMeters: number;
  validCheckpointCount: number;
  totalCheckpointCount: number;
  meanPositionalErrorMeters: number | null;
  rmseMeters: number | null;
  maxPositionalErrorMeters: number | null;
  status: 'pass' | 'fail' | 'insufficient-data';
  details: CheckpointErrorDetail[];
  caveat: string;
}

export interface GeoreferencingSuccess {
  valid: true;
  latitude: number;
  longitude: number;
  offsetEastMeters: number;
  offsetNorthMeters: number;
  slantRangeMeters: number;
  estimatedUncertaintyMeters: number;
}

export interface GeoreferencingFailure {
  valid: false;
  reason: string;
}

export type GeoreferencingResult = GeoreferencingSuccess | GeoreferencingFailure;

export interface SensorMetadata {
  modality: SensorModality;
  platform: string;
  resolutionMeters: number | null;
  captureTimestamp: string;
  spectralBands: string;
  incidenceOrLookAngleDeg: number | null;
  notes: string;
}

export interface RoadNode {
  id: string;
  label: string;
  lat: number;
  lon: number;
}

export interface RoadSegment {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  distanceMeters: number;
  status: 'open' | 'blocked' | 'unknown';
  hazardNote?: string;
  coordinates: [number, number][]; // [lat, lon]
}

export interface Facility {
  id: string;
  name: string;
  type: 'hospital' | 'shelter' | 'depot';
  lat: number;
  lon: number;
  capacity?: number;
  operationalStatus: 'operational' | 'constrained' | 'offline';
}

export interface PopulationZone {
  id: string;
  name: string;
  vulnerabilityIndex: number; // 0..1 normalized
  criticalInfrastructureNearby: boolean;
  infrastructureImpactScore: number; // 0..1 normalized
  polygon: [number, number][]; // [lat, lon]
  description: string;
}

export interface ResourceInventory {
  rescueTeams: number;
  medicalTeams: number;
  ambulances: number;
  rescueBoats: number;
  reliefSupplyKits: number;
  medicalSupplyKits: number;
  emergencyShelterCapacity: number;
}

export interface RawDetection {
  detection_id: string;
  object_class: ObjectClass;
  bounding_box: BoundingBox;
  confidence: number | null;
  image_width: number;
  image_height: number;
  sensor_modality: SensorModality;
  timestamp: string;
  visual_evidence: string;
  uncertainty_indicators: string[];
  zone_id?: string;
  pre_damage_hint?: DamageSeverity;
  ground_anchor?: 'bottom-center' | 'center';
}

export interface DamageAssessment {
  detection_id: string;
  damage_severity: DamageSeverity;
  observable_changes: string;
  evidence_summary: string;
  uncertainty_notes: string;
  requires_human_review: boolean;
}

export interface SpatialAssessment {
  detection_id: string;
  latitude: number | null;
  longitude: number | null;
  telemetry_status: 'valid' | 'missing_telemetry' | 'invalid_projection';
  positional_uncertainty_meters: number | null;
  road_accessible: boolean | null;
  route_status: 'verified_open' | 'caution_unknown' | 'no_verified_route';
  nearest_hospital_name: string | null;
  nearest_hospital_distance_m: number | null;
  nearest_shelter_name: string | null;
  nearest_shelter_distance_m: number | null;
  critical_infrastructure_impact: number; // 0..1
  missing_geographic_info: string[];
  route_path_coords: [number, number][];
}

export interface PriorityFactorBreakdown {
  damage_severity: number; // 0..100
  urgency_of_needs: number;
  population_vulnerability: number;
  critical_infrastructure_impact: number;
  accessibility_constraint: number;
}

export interface PriorityZone {
  zone_id: string;
  zone_name: string;
  priority_rank: number;
  priority_score: number; // 0..100
  classification: PriorityClassification;
  urgency_score: number; // 0..100 kept separate from feasibility
  operational_feasibility: 'Feasible' | 'Constrained' | 'Inaccessible';
  factor_contributions: PriorityFactorBreakdown;
  evidence_summary: string;
  evidence_sources: string[];
  missing_information: string[];
  uncertainty_notes: string;
  requires_human_review: boolean;
  centroid_lat: number | null;
  centroid_lon: number | null;
}

export interface ResourceAllocationItem {
  allocation_id: string;
  zone_id: string;
  zone_name: string;
  priority_rank: number;
  rescue_teams: number;
  medical_teams: number;
  ambulances: number;
  rescue_boats: number;
  relief_supply_kits: number;
  medical_supply_kits: number;
  shelter_capacity_allocated: number;
  route_feasible: boolean;
  route_summary: string;
  rationale: string;
  unmet_needs: string[];
  approval_status: 'Pending Human Approval' | 'Approved (Simulated)' | 'Deferred';
  requires_human_review: boolean;
}

export interface ResourceDeploymentPlan {
  initial_inventory: ResourceInventory;
  allocated_totals: ResourceInventory;
  remaining_inventory: ResourceInventory;
  utilization_percent: number;
  allocations: ResourceAllocationItem[];
  unmet_needs_summary: string[];
  inaccessible_zones: string[];
  advisory_disclaimer: string;
}

export type DeploymentPlan = ResourceDeploymentPlan;

export interface CombinedDetectionRecord {
  detection_id: string;
  object_class: ObjectClass;
  bounding_box: BoundingBox;
  latitude: number | null;
  longitude: number | null;
  damage_severity: DamageSeverity;
  confidence: number | null;
  priority_rank: number | null;
  priority_score: number | null;
  telemetry_status: 'valid' | 'missing_telemetry' | 'invalid_projection';
  recommended_action: string;
  timestamp: string;
  sensor_modality: SensorModality;
  data_provenance: DataProvenance;
  uncertainty_notes: string;
  requires_human_review: boolean;
  visual_evidence: string;
  observable_changes: string;
  nearest_hospital_distance_m: number | null;
  nearest_shelter_distance_m: number | null;
  zone_id: string;
}

export type Detection = CombinedDetectionRecord;

export interface AgentTraceEntry {
  agent_id: 'agent-1' | 'agent-2' | 'agent-3' | 'agent-4' | 'agent-5';
  agent_name: string;
  status: AgentStatus;
  progress_percent: number;
  duration_ms: number;
  input_references: string[];
  input_summary: string;
  output_summary: string;
  evidence_references: string[];
  decision_rationale: string;
  data_provenance: DataProvenance;
  error_message: string | null;
}

export interface AgentInput<TPayload = unknown> {
  executionId?: string;
  provenance: DataProvenance;
  signal?: AbortSignal;
  payload?: TPayload;
}

export interface AgentOutput<TPayload = unknown> {
  data: TPayload;
  trace: AgentTraceEntry;
}

export type AgentExecutionResult<TOutput = StructuredPipelineOutput> =
  | {
      status: 'completed';
      execution_id: string;
      data: TOutput;
      trace: AgentTraceEntry[];
    }
  | {
      status: 'failed';
      execution_id: string;
      failed_agent_id: AgentTraceEntry['agent_id'];
      error: string;
      trace: AgentTraceEntry[];
    }
  | {
      status: 'cancelled';
      execution_id: string;
      cancelled_agent_id: AgentTraceEntry['agent_id'];
      reason: string;
      trace: AgentTraceEntry[];
    };

export interface GeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude] per RFC 7946
  } | null;
  properties: Omit<
    CombinedDetectionRecord,
    'visual_evidence' | 'observable_changes' | 'nearest_hospital_distance_m' | 'nearest_shelter_distance_m' | 'zone_id'
  >;
}

export type GeoJSONFeature = GeoJsonFeature;

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface StructuredPipelineOutput {
  execution_id: string;
  scenario_name: string;
  data_provenance: DataProvenance;
  commander_briefing: string[];
  agent_trace: AgentTraceEntry[];
  detections: CombinedDetectionRecord[];
  priority_zones: PriorityZone[];
  resource_deployment_plan: ResourceDeploymentPlan;
  georeferencing_accuracy: GeoreferencingBenchmarkResult;
  telemetry_caveats: string[];
  warnings: string[];
  geojson: GeoJsonFeatureCollection;
}

export interface IncidentTimelineEvent {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  modality: SensorModality | 'System';
}

export interface ScenarioDataset {
  id: 'scenario-a' | 'scenario-b' | 'scenario-c';
  code: string;
  name: string;
  locationLabel: string;
  disasterType: string;
  summary: string;
  mapCenter: [number, number];
  mapZoom: number;
  postImageUrl: string;
  uavImageUrl: string;
  imageWidth: number;
  imageHeight: number;
  preCaptureTimestamp?: string;
  preDisasterNote: string;
  postDisasterNote: string;
  sensorMetadata: SensorMetadata[];
  cameraIntrinsics: CameraIntrinsics;
  gnssPose: GnssPose;
  checkpoints: GeoreferencingCheckpoint[];
  rawDetections: RawDetection[];
  roadNodes: RoadNode[];
  roadSegments: RoadSegment[];
  facilities: Facility[];
  populationZones: PopulationZone[];
  inventory: ResourceInventory;
  timeline: IncidentTimelineEvent[];
}

export interface DigitalTwinParams {
  severityMultiplier: number; // 0.5 .. 1.5
  rescueTeams: number;
  ambulances: number;
  roadAccessibilityFactor: number; // 0 .. 1
  populationVulnerabilityMultiplier: number; // 0.5 .. 1.5
  shelterCapacityMultiplier: number; // 0.5 .. 2.0
  reliefInventoryMultiplier: number; // 0.5 .. 2.0
}

export interface DigitalTwinSummary {
  totalPriorityScoreAvg: number;
  criticalZoneCount: number;
  allocatedResourcesTotal: number;
  coveragePercent: number;
  shortageCount: number;
  unmetNeedsCount: number;
  feasibleZonesCount: number;
  inaccessibleZonesCount: number;
}

export interface DigitalTwinComparison {
  baseline: DigitalTwinSummary;
  simulated: DigitalTwinSummary;
  simulatedZones: PriorityZone[];
  simulatedPlan: ResourceDeploymentPlan;
  disclaimer: string;
}

export type AppSectionId =
  | 'command-centre'
  | 'vision-intelligence'
  | 'geospatial-intelligence'
  | 'agent-orchestrator'
  | 'risk-prioritisation'
  | 'resource-planner'
  | 'digital-twin'
  | 'reports-exports'
  | 'system-settings';
