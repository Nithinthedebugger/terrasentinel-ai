import type { RoadNode, RoadSegment } from '../types/domain';
import { haversineDistanceMeters } from './pinhole';

export interface RouteEvaluationResult {
  feasible: boolean;
  status: 'verified_open' | 'caution_unknown' | 'no_verified_route';
  reason: string;
  totalDistanceMeters: number | null;
  nodePath: string[];
  segmentIds: string[];
  pathCoordinates: [number, number][];
  unknownSegments: string[];
}

export function findNearestRoadNode(
  lat: number,
  lon: number,
  nodes: RoadNode[]
): { node: RoadNode; distanceMeters: number } | null {
  if (nodes.length === 0) return null;
  let best: RoadNode = nodes[0];
  let bestDist = haversineDistanceMeters(lat, lon, best.lat, best.lon);
  for (let i = 1; i < nodes.length; i++) {
    const d = haversineDistanceMeters(lat, lon, nodes[i].lat, nodes[i].lon);
    if (d < bestDist) {
      bestDist = d;
      best = nodes[i];
    }
  }
  return { node: best, distanceMeters: Number(bestDist.toFixed(1)) };
}

/**
 * Graph-based shortest-path accessibility analysis over scenario road segments.
 * - Explicitly excludes segments with status === 'blocked'.
 * - Flags segments with status === 'unknown'.
 * - If strictVerifiedOnly is true, excludes 'unknown' segments too and returns
 *   "No verified feasible route" if no fully verified open path exists.
 */
export function evaluateRoadAccessibility(
  originLat: number,
  originLon: number,
  targetLat: number,
  targetLon: number,
  nodes: RoadNode[],
  segments: RoadSegment[],
  options: { strictVerifiedOnly?: boolean } = {}
): RouteEvaluationResult {
  if (nodes.length === 0 || segments.length === 0) {
    return {
      feasible: false,
      status: 'no_verified_route',
      reason: 'No verified feasible route: road network data is missing.',
      totalDistanceMeters: null,
      nodePath: [],
      segmentIds: [],
      pathCoordinates: [],
      unknownSegments: [],
    };
  }

  const startNearest = findNearestRoadNode(originLat, originLon, nodes);
  const endNearest = findNearestRoadNode(targetLat, targetLon, nodes);

  if (!startNearest || !endNearest) {
    return {
      feasible: false,
      status: 'no_verified_route',
      reason: 'No verified feasible route: unable to snap coordinates to road graph.',
      totalDistanceMeters: null,
      nodePath: [],
      segmentIds: [],
      pathCoordinates: [],
      unknownSegments: [],
    };
  }

  const strict = options.strictVerifiedOnly ?? true;

  // Build adjacency list excluding blocked roads (and unknown roads when strict=true)
  const adj = new Map<string, Array<{ to: string; segment: RoadSegment }>>();
  for (const n of nodes) {
    adj.set(n.id, []);
  }
  for (const seg of segments) {
    if (seg.status === 'blocked') continue;
    if (strict && seg.status === 'unknown') continue;
    adj.get(seg.fromNodeId)?.push({ to: seg.toNodeId, segment: seg });
    adj.get(seg.toNodeId)?.push({ to: seg.fromNodeId, segment: seg });
  }

  const runDijkstra = (
    graph: Map<string, Array<{ to: string; segment: RoadSegment }>>,
    startId: string,
    endId: string
  ) => {
    const dist = new Map<string, number>();
    const prev = new Map<string, { nodeId: string; segment: RoadSegment } | null>();
    const visited = new Set<string>();

    for (const n of nodes) {
      dist.set(n.id, Infinity);
      prev.set(n.id, null);
    }
    dist.set(startId, 0);

    while (visited.size < nodes.length) {
      let currentId: string | null = null;
      let smallest = Infinity;
      for (const [id, d] of dist.entries()) {
        if (!visited.has(id) && d < smallest) {
          smallest = d;
          currentId = id;
        }
      }
      if (!currentId || smallest === Infinity) break;
      if (currentId === endId) break;
      visited.add(currentId);

      const neighbors = graph.get(currentId) || [];
      for (const edge of neighbors) {
        if (visited.has(edge.to)) continue;
        const alt = smallest + edge.segment.distanceMeters;
        if (alt < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, alt);
          prev.set(edge.to, { nodeId: currentId, segment: edge.segment });
        }
      }
    }

    const totalDist = dist.get(endId) ?? Infinity;
    if (!Number.isFinite(totalDist)) {
      return null;
    }

    const nodePath: string[] = [];
    const usedSegments: RoadSegment[] = [];
    let curr: string | null = endId;
    while (curr) {
      nodePath.unshift(curr);
      const step = prev.get(curr);
      if (!step) break;
      usedSegments.unshift(step.segment);
      curr = step.nodeId;
    }

    return { totalDist, nodePath, usedSegments };
  };

  const strictResult = runDijkstra(adj, startNearest.node.id, endNearest.node.id);
  if (strictResult) {
    const coords: [number, number][] = [];
    for (const seg of strictResult.usedSegments) {
      for (const pt of seg.coordinates) {
        coords.push(pt);
      }
    }
    if (coords.length === 0) {
      coords.push([startNearest.node.lat, startNearest.node.lon], [endNearest.node.lat, endNearest.node.lon]);
    }
    const unknownSegments = strictResult.usedSegments
      .filter((s) => s.status === 'unknown')
      .map((s) => s.name);

    return {
      feasible: unknownSegments.length === 0,
      status: unknownSegments.length === 0 ? 'verified_open' : 'caution_unknown',
      reason:
        unknownSegments.length === 0
          ? 'Simulated route traverses verified-open road segments (requires field verification before dispatch).'
          : `Unverified route traverses segments with unknown road status: ${unknownSegments.join(', ')}.`,
      totalDistanceMeters: Number(
        (strictResult.totalDist + startNearest.distanceMeters + endNearest.distanceMeters).toFixed(1)
      ),
      nodePath: strictResult.nodePath,
      segmentIds: strictResult.usedSegments.map((s) => s.id),
      pathCoordinates: coords,
      unknownSegments,
    };
  }

  // Check if a path exists only through 'unknown' roads so we can clearly flag them
  if (strict) {
    const adjWithUnknown = new Map<string, Array<{ to: string; segment: RoadSegment }>>();
    for (const n of nodes) adjWithUnknown.set(n.id, []);
    for (const seg of segments) {
      if (seg.status === 'blocked') continue;
      adjWithUnknown.get(seg.fromNodeId)?.push({ to: seg.toNodeId, segment: seg });
      adjWithUnknown.get(seg.toNodeId)?.push({ to: seg.fromNodeId, segment: seg });
    }
    const cautionResult = runDijkstra(adjWithUnknown, startNearest.node.id, endNearest.node.id);
    if (cautionResult) {
      const unknownNames = cautionResult.usedSegments
        .filter((s) => s.status === 'unknown')
        .map((s) => s.name);
      return {
        feasible: false,
        status: 'no_verified_route',
        reason: `No verified feasible route: only path traverses unverified road segment(s) (${unknownNames.join(', ')}).`,
        totalDistanceMeters: Number(
          (cautionResult.totalDist + startNearest.distanceMeters + endNearest.distanceMeters).toFixed(1)
        ),
        nodePath: cautionResult.nodePath,
        segmentIds: cautionResult.usedSegments.map((s) => s.id),
        pathCoordinates: [],
        unknownSegments: unknownNames,
      };
    }
  }

  return {
    feasible: false,
    status: 'no_verified_route',
    reason: 'No verified feasible route: all connecting corridors are blocked or severed.',
    totalDistanceMeters: null,
    nodePath: [],
    segmentIds: [],
    pathCoordinates: [],
    unknownSegments: [],
  };
}
