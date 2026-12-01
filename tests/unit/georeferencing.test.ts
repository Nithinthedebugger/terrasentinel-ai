import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../src/data/scenarios';
import {
  buildIntrinsicMatrix,
  enuOffsetToWgs84,
  evaluateGeoreferencingBenchmark,
  getGroundAnchorPixel,
  haversineDistanceMeters,
  intersectRayWithGroundPlane,
  pixelToCameraRay,
  projectPixelToWgs84,
  rotateCameraRayToEnu,
} from '../../src/georeferencing/pinhole';
import {
  evaluateRoadAccessibility,
  findNearestRoadNode,
} from '../../src/georeferencing/routing';
import type { RoadNode, RoadSegment } from '../../src/types/domain';

describe('Mathematical Georeferencing Engine', () => {
  const baseIntrinsics = {
    focalLengthMm: 24,
    sensorWidthMm: 36,
    sensorHeightMm: 24,
    imageWidth: 1280,
    imageHeight: 720,
    principalPointX: 640,
    principalPointY: 360,
  };

  const basePose = {
    latitude: 13.0285,
    longitude: 80.2645,
    altitudeAglMeters: 180,
    yawDeg: 0,
    pitchDeg: -90,
    rollDeg: 0,
    timestamp: '2026-11-30T08:42:00Z',
  };

  it('projects principal point at nadir directly onto GNSS origin', () => {
    const res = projectPixelToWgs84(640, 360, baseIntrinsics, basePose);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(Math.abs(res.latitude - basePose.latitude)).toBeLessThan(1e-6);
      expect(Math.abs(res.longitude - basePose.longitude)).toBeLessThan(1e-6);
      expect(Math.abs(res.offsetEastMeters)).toBeLessThan(0.01);
      expect(Math.abs(res.offsetNorthMeters)).toBeLessThan(0.01);
    }
    // Second call exercises memoization cache hit
    const cached = projectPixelToWgs84(640, 360, baseIntrinsics, basePose);
    expect(cached).toEqual(res);
  });

  it('handles yaw 0/90/180/270, oblique pitch, and roll 90 consistently', () => {
    const k = buildIntrinsicMatrix(baseIntrinsics);
    const centerRay = pixelToCameraRay(640, 360, k);

    const northRay = rotateCameraRayToEnu(centerRay, 0, -45, 0);
    expect(northRay[1]).toBeGreaterThan(0.6); // North
    expect(Math.abs(northRay[0])).toBeLessThan(1e-6);

    const eastRay = rotateCameraRayToEnu(centerRay, 90, -45, 0);
    expect(eastRay[0]).toBeGreaterThan(0.6); // East
    expect(Math.abs(eastRay[1])).toBeLessThan(1e-6);

    const southRay = rotateCameraRayToEnu(centerRay, 180, -45, 0);
    expect(southRay[1]).toBeLessThan(-0.6); // South

    const westRay = rotateCameraRayToEnu(centerRay, 270, -45, 0);
    expect(westRay[0]).toBeLessThan(-0.6); // West

    const rolled = projectPixelToWgs84(740, 360, baseIntrinsics, {
      ...basePose,
      pitchDeg: -65,
      rollDeg: 90,
    });
    expect(rolled.valid).toBe(true);

    const scenarioB = SCENARIOS[1]; // yaw=18, pitch=-72, roll=2
    const res = projectPixelToWgs84(
      scenarioB.cameraIntrinsics.principalPointX,
      scenarioB.cameraIntrinsics.principalPointY,
      scenarioB.cameraIntrinsics,
      scenarioB.gnssPose
    );
    expect(res.valid).toBe(true);
    if (res.valid) {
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

  it('rejects invalid camera parameters, out-of-frame pixels, missing telemetry, and pole/slant extremes', () => {
    const badIntrinsics = { ...baseIntrinsics, focalLengthMm: -5 };
    expect(() => buildIntrinsicMatrix(badIntrinsics)).toThrow();
    expect(projectPixelToWgs84(640, 360, badIntrinsics, basePose).valid).toBe(false);
    expect(projectPixelToWgs84(640, 360, null, basePose).valid).toBe(false);
    expect(projectPixelToWgs84(640, 360, baseIntrinsics, null).valid).toBe(false);
    expect(projectPixelToWgs84(Number.NaN, 360, baseIntrinsics, basePose).valid).toBe(false);

    // Out-of-frame pixel rejection
    expect(projectPixelToWgs84(-1, 360, baseIntrinsics, basePose).valid).toBe(false);
    expect(projectPixelToWgs84(1281, 360, baseIntrinsics, basePose).valid).toBe(false);
    expect(projectPixelToWgs84(640, -1, baseIntrinsics, basePose).valid).toBe(false);
    expect(projectPixelToWgs84(640, 721, baseIntrinsics, basePose).valid).toBe(false);

    // ENU & ray intersection edge rejections
    expect(intersectRayWithGroundPlane([0, 0, -1], 0).valid).toBe(false);
    expect(intersectRayWithGroundPlane([0, 0, -0.0001], 500).valid).toBe(false);
    expect(intersectRayWithGroundPlane([0, 0, -0.06], 50000).valid).toBe(false);
    expect(enuOffsetToWgs84(90, 0, 10, 10).valid).toBe(false); // Pole
    expect(enuOffsetToWgs84(13, 80, Number.NaN, 10).valid).toBe(false);
  });

  it('rejects near-horizon or upward rays and computes ground-anchor pixels properly', () => {
    const horizonPose = { ...basePose, pitchDeg: 0 };
    expect(projectPixelToWgs84(640, 100, baseIntrinsics, horizonPose).valid).toBe(false);
    expect(getGroundAnchorPixel([100, 200, 40, 60], 'bottom-center')).toEqual([120, 260]);
    expect(getGroundAnchorPixel([100, 200, 40, 60], 'center')).toEqual([120, 230]);

    const badBench = evaluateGeoreferencingBenchmark(
      [
        {
          checkpointId: 'BAD-1',
          label: 'Out of bounds GT',
          pixelX: 640,
          pixelY: 360,
          groundTruthLat: 95,
          groundTruthLon: 80,
          sourceNote: 'Invalid',
        },
        {
          checkpointId: 'BAD-2',
          label: 'Out of frame pixel',
          pixelX: 5000,
          pixelY: 360,
          groundTruthLat: 13.02,
          groundTruthLon: 80.26,
          sourceNote: 'Invalid',
        },
      ],
      baseIntrinsics,
      basePose
    );
    expect(badBench.status).toBe('insufficient-data');
    expect(badBench.validCheckpointCount).toBe(0);
  });
});

describe('Dijkstra Road Accessibility Routing', () => {
  const nodes: RoadNode[] = [
    { id: 'n1', label: 'Depot', lat: 13.0, lon: 80.0 },
    { id: 'n2', label: 'Mid', lat: 13.002, lon: 80.0 },
    { id: 'n3', label: 'Target', lat: 13.004, lon: 80.0 },
  ];

  it('returns no verified route for empty road networks', () => {
    expect(findNearestRoadNode(13.0, 80.0, [])).toBeNull();
    const res = evaluateRoadAccessibility(13.0, 80.0, 13.004, 80.0, [], []);
    expect(res.feasible).toBe(false);
    expect(res.status).toBe('no_verified_route');
  });

  it('flags unknown corridors under strictVerifiedOnly=true and allows caution under strictVerifiedOnly=false', () => {
    const segments: RoadSegment[] = [
      {
        id: 's1',
        name: 'Open Leg',
        fromNodeId: 'n1',
        toNodeId: 'n2',
        distanceMeters: 220,
        status: 'open',
        coordinates: [
          [13.0, 80.0],
          [13.002, 80.0],
        ],
      },
      {
        id: 's2',
        name: 'Unverified Bridge',
        fromNodeId: 'n2',
        toNodeId: 'n3',
        distanceMeters: 220,
        status: 'unknown',
        coordinates: [
          [13.002, 80.0],
          [13.004, 80.0],
        ],
      },
    ];

    const strictRes = evaluateRoadAccessibility(13.0, 80.0, 13.004, 80.0, nodes, segments, {
      strictVerifiedOnly: true,
    });
    expect(strictRes.feasible).toBe(false);
    expect(strictRes.unknownSegments).toContain('Unverified Bridge');

    const permissiveRes = evaluateRoadAccessibility(13.0, 80.0, 13.004, 80.0, nodes, segments, {
      strictVerifiedOnly: false,
    });
    expect(permissiveRes.feasible).toBe(false);
    expect(permissiveRes.status).toBe('caution_unknown');
    expect(permissiveRes.totalDistanceMeters).toBeGreaterThan(400);
  });

  it('computes verified_open path when all traversed segments are open', () => {
    const segments: RoadSegment[] = [
      {
        id: 's1',
        name: 'Open Leg 1',
        fromNodeId: 'n1',
        toNodeId: 'n2',
        distanceMeters: 220,
        status: 'open',
        coordinates: [
          [13.0, 80.0],
          [13.002, 80.0],
        ],
      },
      {
        id: 's2',
        name: 'Open Leg 2',
        fromNodeId: 'n2',
        toNodeId: 'n3',
        distanceMeters: 220,
        status: 'open',
        coordinates: [
          [13.002, 80.0],
          [13.004, 80.0],
        ],
      },
    ];
    const ok = evaluateRoadAccessibility(13.0, 80.0, 13.004, 80.0, nodes, segments, {
      strictVerifiedOnly: true,
    });
    expect(ok.feasible).toBe(true);
    expect(ok.status).toBe('verified_open');
    expect(ok.segmentIds).toEqual(['s1', 's2']);
  });
});
