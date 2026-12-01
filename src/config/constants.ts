/**
 * Centralized domain, georeferencing, security, and scoring configuration constants.
 */

export const WGS84_CONSTANTS = {
  SEMI_MAJOR_AXIS_METERS: 6378137.0,
  FLATTENING: 1 / 298.257223563,
  MEAN_EARTH_RADIUS_METERS: 6371000,
  MIN_DEPRESSION_SIN_THRESHOLD: -0.05, // ~2.86 deg below horizon
  MAX_SLANT_RANGE_METERS: 250_000,
  POLE_COS_EPSILON: 1e-6,
  GNSS_BASE_CEP_METERS: 1.8,
  ANGULAR_POINTING_UNCERTAINTY_DEG: 0.25,
  PROJECTION_MEMO_MAX_ENTRIES: 2000,
  SYNTHETIC_BENCHMARK_TARGET_METERS: 10,
} as const;

export const SCORING_CONFIG = {
  WEIGHTS: {
    damageSeverity: 0.30,
    urgencyOfNeeds: 0.25,
    populationVulnerability: 0.20,
    criticalInfrastructureImpact: 0.15,
    accessibilityConstraint: 0.10,
  },
  CLASSIFICATION_THRESHOLDS: {
    CRITICAL: 75,
    HIGH: 55,
    MEDIUM: 35,
  },
  SEVERITY_NORMALIZED: {
    Destroyed: 1.0,
    Major: 0.78,
    Minor: 0.42,
    Intact: 0.1,
    Unknown: 0.55,
  },
  LOW_CONFIDENCE_UNKNOWN_THRESHOLD: 0.45,
  HUMAN_REVIEW_CONFIDENCE_THRESHOLD: 0.85,
  INACCESSIBLE_ROAD_FACTOR_THRESHOLD: 0.35,
  CONSTRAINED_ROAD_FACTOR_THRESHOLD: 0.75,
} as const;

export const RESOURCE_DEMAND_PROFILE = {
  Critical: { rescueTeams: 2, medicalTeams: 2, ambulances: 2, boats: 2, reliefKits: 120, medicalKits: 60, shelterCap: 160 },
  High: { rescueTeams: 1, medicalTeams: 1, ambulances: 1, boats: 1, reliefKits: 80, medicalKits: 35, shelterCap: 100 },
  Medium: { rescueTeams: 1, medicalTeams: 0, ambulances: 1, boats: 1, reliefKits: 40, medicalKits: 15, shelterCap: 50 },
  Low: { rescueTeams: 1, medicalTeams: 0, ambulances: 1, boats: 1, reliefKits: 40, medicalKits: 15, shelterCap: 50 },
} as const;

export const SERVER_SECURITY_CONFIG = {
  GEMINI_MODEL_ID: 'gemini-4-hydrogen',
  GEMINI_TIMEOUT_MS: 30_000,
  CLIENT_FETCH_TIMEOUT_MS: 35_000,
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_MAX_REQUESTS: 20,
  MAX_IMAGE_DIMENSION_PX: 16_384,
  MAX_BASE64_LENGTH: 14 * 1024 * 1024,
} as const;

export const VIDEO_SAMPLING_DEFAULTS = {
  MIN_INTERVAL_SEC: 0.5,
  DEFAULT_INTERVAL_SEC: 1.5,
  MIN_FRAMES: 1,
  MAX_FRAMES_CAP: 12,
  DEFAULT_MAX_FRAMES: 5,
  MIN_DIMENSION_PX: 320,
  MAX_DIMENSION_PX: 1280,
  DEFAULT_DIMENSION_PX: 960,
} as const;
