import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../src/data/scenarios';
import {
  evaluateGeoreferencingBenchmark,
  haversineDistanceMeters,
  projectPixelToWgs84,
} from '../../src/georeferencing/pinhole';

describe('Mathematical Georeferencing Engine', () => {
  it('projects principal point at nadir directly onto GNSS origin', () => {
    const intrinsics = {
      focalLengthMm: 24,
      sensorWidthMm: 36,
      sensorHeightMm: 24,
      imageWidth: 1280,
      imageHeight: 720,
      principalPointX: 640,
      principalPointY: 360,
    };
    const pose = {
      latitude: 13.0285,
      longitude: 80.2645,
      altitudeAglMeters: 180,
      yawDeg: 0,
      pitchDeg: -90,
      rollDeg: 0,
      timestamp: '2026-11-30T08:42:00Z',
    };

    const res = projectPixelToWgs84(640, 360, intrinsics, pose);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(Math.abs(res.latitude - pose.latitude)).toBeLessThan(1e-6);
      expect(Math.abs(res.longitude - pose.longitude)).toBeLessThan(1e-6);
      expect(Math.abs(res.offsetEastMeters)).toBeLessThan(0.01);
      expect(Math.abs(res.offsetNorthMeters)).toBeLessThan(0.01);
    }
  });

  it('handles non-zero yaw, pitch, and roll consistently', () => {
    const scenarioB = SCENARIOS[1]; // yaw=18, pitch=-72, roll=2
    const res = projectPixelToWgs84(
      scenarioB.cameraIntrinsics.principalPointX,
      scenarioB.cameraIntrinsics.principalPointY,
      scenarioB.cameraIntrinsics,
      scenarioB.gnssPose
    );
    expect(res.valid).toBe(true);
    if (res.valid) {
      // With pitch=-72 deg (18 deg forward of nadir) and yaw=18 deg, ground intercept shifts North-East
      expect(res.offsetNorthMeters).toBeGreaterThan(40);
      expect(res.offsetEastMeters).toBeGreaterThan(10);
      const dist = haversineDistanceMeters(
        scenarioB.gnssPose.latitude,
        scenarioB.gnssPose.longitude,
        res.latitude,
        res.longitude
      );
      expect(dist).toBeGreaterThan(50);
      expect(dist).toBeLessThan(120);
    }
  });

  it('achieves synthetic benchmark MPE < 10m against independent checkpoints across all 3 scenarios', () => {
    for (const scenario of SCENARIOS) {
      const benchmark = evaluateGeoreferencingBenchmark(
        scenario.checkpoints,
        scenario.cameraIntrinsics,
        scenario.gnssPose
      );
      expect(benchmark.status).toBe('pass');
      expect(benchmark.validCheckpointCount).toBe(scenario.checkpoints.length);
      expect(benchmark.meanPositionalErrorMeters).not.toBeNull();
      expect(benchmark.meanPositionalErrorMeters!).toBeLessThan(10);
    }
  });

  it('rejects invalid camera parameters and missing telemetry', () => {
    const validPose = SCENARIOS[0].gnssPose;
    const badIntrinsics = { ...SCENARIOS[0].cameraIntrinsics, focalLengthMm: -5 };
    const r1 = projectPixelToWgs84(640, 360, badIntrinsics, validPose);
    expect(r1.valid).toBe(false);

    const r2 = projectPixelToWgs84(640, 360, null, validPose);
    expect(r2.valid).toBe(false);

    const r3 = projectPixelToWgs84(640, 360, SCENARIOS[0].cameraIntrinsics, null);
    expect(r3.valid).toBe(false);
  });

  it('rejects near-horizon or upward rays with invalid ground intersections', () => {
    const horizonPose = {
      ...SCENARIOS[0].gnssPose,
      pitchDeg: 0, // pointing straight at horizon
    };
    // Upper half of image points above horizon -> must be rejected
    const res = projectPixelToWgs84(640, 100, SCENARIOS[0].cameraIntrinsics, horizonPose);
    expect(res.valid).toBe(false);
  });
});
