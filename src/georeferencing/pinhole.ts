/**
 * Deterministic Pinhole-Camera Mathematical Georeferencing Engine
 *
 * Coordinate Frames & Conventions:
 * - Local Tangent Frame (ENU): +X = East (m), +Y = North (m), +Z = Up (m).
 *   Flat ground plane assumed at Z = 0 relative to local terrain datum; camera located at (0, 0, altitudeAglMeters).
 * - Camera Frame: +x_c = right across image columns (u), +y_c = down across image rows (v), +z_c = forward along optical axis.
 * - Orientation Angles (degrees):
 *   - yawDeg: clockwise heading from True North (0 deg = North, 90 deg = East, 180 deg = South, 270 deg = West).
 *   - pitchDeg: camera optical axis elevation relative to horizontal (0 deg = horizon, -90 deg = nadir straight down).
 *   - rollDeg: clockwise rotation around optical axis +z_c when looking forward.
 * - Rotation Order:
 *   Starting from North-aligned horizontal camera (x_c = East, y_c = Down, z_c = North):
 *   1. Roll around optical axis (+z_c)
 *   2. Pitch around lateral camera axis (+x_c)
 *   3. Yaw clockwise around vertical ENU +Z axis
 * - Ground-Contact Anchor:
 *   For upright detections (person, vehicle, building), defaults to bottom-center [x + w/2, y + h]
 *   so rays intersect the ground plane at the object's base rather than elevated roof tops.
 *   For surface/flat detections (or explicit 'center'), uses [x + w/2, y + h/2].
 */

import type {
  BoundingBox,
  CameraIntrinsics,
  CheckpointErrorDetail,
  GeoreferencingBenchmarkResult,
  GeoreferencingCheckpoint,
  GeoreferencingFailure,
  GeoreferencingResult,
  GeoreferencingSuccess,
  GnssPose,
} from '../types/domain';
import { WGS84_CONSTANTS } from '../config/constants';
import {
  isFiniteNumber,
  validateCameraIntrinsics,
  validateCoordinates,
  validateGnssPose,
} from '../validation/security';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const WGS84_A = WGS84_CONSTANTS.SEMI_MAJOR_AXIS_METERS;
const WGS84_F = WGS84_CONSTANTS.FLATTENING;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);

export interface IntrinsicMatrix {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  matrix: [[number, number, number], [number, number, number], [number, number, number]];
}

export type ProjectionSuccess = GeoreferencingSuccess;
export type ProjectionFailure = GeoreferencingFailure;
export type ProjectionResult = GeoreferencingResult;

const projectionMemo = new Map<string, ProjectionResult>();

function setMemoBounded(key: string, value: ProjectionResult): void {
  if (projectionMemo.size >= WGS84_CONSTANTS.PROJECTION_MEMO_MAX_ENTRIES) {
    const oldestKey = projectionMemo.keys().next().value;
    if (oldestKey !== undefined) {
      projectionMemo.delete(oldestKey);
    }
  }
  projectionMemo.set(key, value);
}

export function buildIntrinsicMatrix(intrinsics: CameraIntrinsics): IntrinsicMatrix {
  const check = validateCameraIntrinsics(intrinsics);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid camera intrinsics.');
  }
  const fx = (intrinsics.focalLengthMm / intrinsics.sensorWidthMm) * intrinsics.imageWidth;
  const fy = (intrinsics.focalLengthMm / intrinsics.sensorHeightMm) * intrinsics.imageHeight;
  const cx = intrinsics.principalPointX;
  const cy = intrinsics.principalPointY;
  return {
    fx,
    fy,
    cx,
    cy,
    matrix: [
      [fx, 0, cx],
      [0, fy, cy],
      [0, 0, 1],
    ],
  };
}

/**
 * Step 2: Pixel (u, v) to normalized camera-frame ray vector [xc, yc, zc].
 */
export function pixelToCameraRay(
  u: number,
  v: number,
  K: IntrinsicMatrix
): [number, number, number] {
  const xc = (u - K.cx) / K.fx;
  const yc = (v - K.cy) / K.fy;
  const zc = 1.0;
  const norm = Math.hypot(xc, yc, zc);
  return [xc / norm, yc / norm, zc / norm];
}

/**
 * Step 3: Rotate camera-frame ray into ENU world tangent coordinates.
 */
export function rotateCameraRayToEnu(
  rayCam: [number, number, number],
  yawDeg: number,
  pitchDeg: number,
  rollDeg: number
): [number, number, number] {
  const [xc, yc, zc] = rayCam;

  // 1. Roll around optical axis (+z_c)
  const r = rollDeg * DEG_TO_RAD;
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);
  const x1 = xc * cosR - yc * sinR;
  const y1 = xc * sinR + yc * cosR;
  const z1 = zc;

  // 2. Pitch around lateral axis (+x1)
  const p = pitchDeg * DEG_TO_RAD;
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const up1 = -y1;
  const fwd2 = z1 * cosP - up1 * sinP;
  const up2 = z1 * sinP + up1 * cosP;
  const east2 = x1;

  // 3. Yaw clockwise from North around ENU +Z (Up)
  const yw = yawDeg * DEG_TO_RAD;
  const cosY = Math.cos(yw);
  const sinY = Math.sin(yw);

  const east = east2 * cosY + fwd2 * sinY;
  const north = -east2 * sinY + fwd2 * cosY;
  const up = up2;

  return [east, north, up];
}

/**
 * Step 4 & 5: Intersect ENU ray from (0, 0, altitudeAglMeters) with ground plane Z = 0.
 * Rejects upward or near-horizon rays where rayUp >= MIN_DEPRESSION_SIN_THRESHOLD (-0.05).
 */
export function intersectRayWithGroundPlane(
  rayEnu: [number, number, number],
  altitudeAglMeters: number
): { valid: true; eastMeters: number; northMeters: number; slantRangeMeters: number } | { valid: false; reason: string } {
  const [re, rn, ru] = rayEnu;
  if (!isFiniteNumber(re) || !isFiniteNumber(rn) || !isFiniteNumber(ru)) {
    return { valid: false, reason: 'Non-finite ray components.' };
  }
  if (!isFiniteNumber(altitudeAglMeters) || altitudeAglMeters <= 0) {
    return { valid: false, reason: 'Altitude AGL must be positive.' };
  }
  if (ru >= WGS84_CONSTANTS.MIN_DEPRESSION_SIN_THRESHOLD) {
    return {
      valid: false,
      reason: 'Ray points above or too close to horizon (depression angle < 2.86 deg); ground intersection rejected.',
    };
  }
  const t = -altitudeAglMeters / ru;
  if (!isFiniteNumber(t) || t <= 0 || t > WGS84_CONSTANTS.MAX_SLANT_RANGE_METERS) {
    return { valid: false, reason: 'Ray-ground intersection distance exceeds valid operating envelope.' };
  }
  return {
    valid: true,
    eastMeters: re * t,
    northMeters: rn * t,
    slantRangeMeters: t,
  };
}

/**
 * Step 6 & 7: Convert local ENU ground offset (dE, dN) to WGS84 (latitude, longitude).
 */
export function enuOffsetToWgs84(
  originLatDeg: number,
  originLonDeg: number,
  eastMeters: number,
  northMeters: number
): { valid: true; latitude: number; longitude: number } | { valid: false; reason: string } {
  const originCheck = validateCoordinates(originLatDeg, originLonDeg);
  if (!originCheck.valid) {
    return { valid: false, reason: originCheck.error || 'Invalid GNSS origin coordinates.' };
  }
  if (!isFiniteNumber(eastMeters) || !isFiniteNumber(northMeters)) {
    return { valid: false, reason: 'Local ground offsets must be finite numbers.' };
  }

  const latRad = originLatDeg * DEG_TO_RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  if (Math.abs(cosLat) < WGS84_CONSTANTS.POLE_COS_EPSILON) {
    return { valid: false, reason: 'Local tangent plane undefined directly at geographic poles.' };
  }

  const denom = 1 - WGS84_E2 * sinLat * sinLat;
  const radiusMeridian = (WGS84_A * (1 - WGS84_E2)) / Math.pow(denom, 1.5);
  const radiusPrimeVertical = WGS84_A / Math.sqrt(denom);

  const dLatRad = northMeters / radiusMeridian;
  const dLonRad = eastMeters / (radiusPrimeVertical * cosLat);

  const latitude = originLatDeg + dLatRad * RAD_TO_DEG;
  const longitude = originLonDeg + dLonRad * RAD_TO_DEG;

  const outCheck = validateCoordinates(latitude, longitude);
  if (!outCheck.valid) {
    return { valid: false, reason: outCheck.error || 'Projected coordinates out of WGS84 bounds.' };
  }

  return {
    valid: true,
    latitude: Number(latitude.toFixed(7)),
    longitude: Number(longitude.toFixed(7)),
  };
}

export function getGroundAnchorPixel(
  bbox: BoundingBox,
  anchorMode: 'bottom-center' | 'center' = 'bottom-center'
): [number, number] {
  const [x, y, w, h] = bbox;
  if (anchorMode === 'center') {
    return [x + w / 2, y + h / 2];
  }
  return [x + w / 2, y + h];
}

export function projectPixelToWgs84(
  pixelX: number,
  pixelY: number,
  intrinsics: CameraIntrinsics | null | undefined,
  pose: GnssPose | null | undefined
): ProjectionResult {
  if (!isFiniteNumber(pixelX) || !isFiniteNumber(pixelY)) {
    return { valid: false, reason: 'Pixel coordinates must be finite numbers.' };
  }
  const intrinsicsCheck = validateCameraIntrinsics(intrinsics);
  if (!intrinsicsCheck.valid || !intrinsics) {
    return { valid: false, reason: intrinsicsCheck.error || 'Missing or invalid camera intrinsics.' };
  }
  if (
    pixelX < 0 ||
    pixelX > intrinsics.imageWidth ||
    pixelY < 0 ||
    pixelY > intrinsics.imageHeight
  ) {
    return { valid: false, reason: 'Pixel coordinates fall outside calibrated sensor image bounds.' };
  }
  const poseCheck = validateGnssPose(pose);
  if (!poseCheck.valid || !pose) {
    return { valid: false, reason: poseCheck.error || 'Missing or invalid GNSS pose.' };
  }

  const cacheKey = `${pixelX.toFixed(2)}:${pixelY.toFixed(2)}:${intrinsics.focalLengthMm}:${intrinsics.sensorWidthMm}:${intrinsics.sensorHeightMm}:${intrinsics.imageWidth}:${intrinsics.imageHeight}:${intrinsics.principalPointX}:${intrinsics.principalPointY}:${pose.latitude}:${pose.longitude}:${pose.altitudeAglMeters}:${pose.yawDeg}:${pose.pitchDeg}:${pose.rollDeg}`;
  const cached = projectionMemo.get(cacheKey);
  if (cached) {
    return cached;
  }

  const K = buildIntrinsicMatrix(intrinsics);
  const rayCam = pixelToCameraRay(pixelX, pixelY, K);
  const rayEnu = rotateCameraRayToEnu(rayCam, pose.yawDeg, pose.pitchDeg, pose.rollDeg);
  const hit = intersectRayWithGroundPlane(rayEnu, pose.altitudeAglMeters);
  if (!hit.valid) {
    const failure: ProjectionFailure = { valid: false, reason: hit.reason };
    setMemoBounded(cacheKey, failure);
    return failure;
  }

  const wgs84 = enuOffsetToWgs84(
    pose.latitude,
    pose.longitude,
    hit.eastMeters,
    hit.northMeters
  );
  if (!wgs84.valid) {
    const failure: ProjectionFailure = { valid: false, reason: wgs84.reason };
    setMemoBounded(cacheKey, failure);
    return failure;
  }

  const angularErrM =
    hit.slantRangeMeters * (WGS84_CONSTANTS.ANGULAR_POINTING_UNCERTAINTY_DEG * DEG_TO_RAD);
  const gsdMeters =
    (hit.slantRangeMeters * intrinsics.sensorWidthMm) /
    (intrinsics.focalLengthMm * intrinsics.imageWidth);
  const estimatedUncertaintyMeters = Number(
    Math.hypot(WGS84_CONSTANTS.GNSS_BASE_CEP_METERS, angularErrM, gsdMeters * 2).toFixed(2)
  );

  const result: ProjectionSuccess = {
    valid: true,
    latitude: wgs84.latitude,
    longitude: wgs84.longitude,
    offsetEastMeters: Number(hit.eastMeters.toFixed(3)),
    offsetNorthMeters: Number(hit.northMeters.toFixed(3)),
    slantRangeMeters: Number(hit.slantRangeMeters.toFixed(2)),
    estimatedUncertaintyMeters,
  };
  setMemoBounded(cacheKey, result);
  return result;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = WGS84_CONSTANTS.MEAN_EARTH_RADIUS_METERS;
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLam = (lon2 - lon1) * DEG_TO_RAD;

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam / 2) * Math.sin(dLam / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function evaluateGeoreferencingBenchmark(
  checkpoints: GeoreferencingCheckpoint[],
  intrinsics: CameraIntrinsics | null | undefined,
  pose: GnssPose | null | undefined,
  benchmarkType: 'Synthetic Independent Reference Benchmark' | 'User Telemetry Benchmark' = 'Synthetic Independent Reference Benchmark',
  targetAccuracyMeters = 10
): GeoreferencingBenchmarkResult {
  const details: CheckpointErrorDetail[] = [];
  const validErrors: number[] = [];

  for (const cp of checkpoints) {
    const gtCheck = validateCoordinates(cp.groundTruthLat, cp.groundTruthLon);
    if (!gtCheck.valid) {
      details.push({
        checkpointId: cp.checkpointId,
        label: cp.label,
        estimatedLat: null,
        estimatedLon: null,
        groundTruthLat: cp.groundTruthLat,
        groundTruthLon: cp.groundTruthLon,
        errorMeters: null,
        valid: false,
        reason: gtCheck.error,
      });
      continue;
    }

    const proj = projectPixelToWgs84(cp.pixelX, cp.pixelY, intrinsics, pose);
    if (!proj.valid) {
      details.push({
        checkpointId: cp.checkpointId,
        label: cp.label,
        estimatedLat: null,
        estimatedLon: null,
        groundTruthLat: cp.groundTruthLat,
        groundTruthLon: cp.groundTruthLon,
        errorMeters: null,
        valid: false,
        reason: proj.reason,
      });
      continue;
    }

    const err = haversineDistanceMeters(
      proj.latitude,
      proj.longitude,
      cp.groundTruthLat,
      cp.groundTruthLon
    );
    const roundedErr = Number(err.toFixed(2));
    validErrors.push(roundedErr);

    details.push({
      checkpointId: cp.checkpointId,
      label: cp.label,
      estimatedLat: proj.latitude,
      estimatedLon: proj.longitude,
      groundTruthLat: cp.groundTruthLat,
      groundTruthLon: cp.groundTruthLon,
      errorMeters: roundedErr,
      valid: true,
    });
  }

  if (validErrors.length === 0) {
    return {
      benchmarkType,
      targetAccuracyMeters,
      validCheckpointCount: 0,
      totalCheckpointCount: checkpoints.length,
      meanPositionalErrorMeters: null,
      rmseMeters: null,
      maxPositionalErrorMeters: null,
      status: 'insufficient-data',
      details,
      caveat:
        'Insufficient valid checkpoints or missing camera/GNSS telemetry to evaluate positional accuracy.',
    };
  }

  const mpe = validErrors.reduce((sum, e) => sum + e, 0) / validErrors.length;
  const rmse = Math.sqrt(
    validErrors.reduce((sum, e) => sum + e * e, 0) / validErrors.length
  );
  const maxErr = Math.max(...validErrors);

  return {
    benchmarkType,
    targetAccuracyMeters,
    validCheckpointCount: validErrors.length,
    totalCheckpointCount: checkpoints.length,
    meanPositionalErrorMeters: Number(mpe.toFixed(2)),
    rmseMeters: Number(rmse.toFixed(2)),
    maxPositionalErrorMeters: Number(maxErr.toFixed(2)),
    status: mpe < targetAccuracyMeters ? 'pass' : 'fail',
    details,
    caveat:
      'Synthetic benchmark accuracy evaluates deterministic projection math against independent scenario reference checkpoints; it does not replace calibrated field survey validation.',
  };
}
