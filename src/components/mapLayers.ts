import L from 'leaflet';
import { evaluateRoadAccessibility } from '../georeferencing/routing';
import type {
  CombinedDetectionRecord,
  Facility,
  PopulationZone,
  PriorityZone,
  RoadNode,
  RoadSegment,
} from '../types/domain';

export const SEVERITY_HEX: Record<string, string> = {
  Destroyed: '#F87171',
  Critical: '#F87171',
  Major: '#FBBF24',
  High: '#FBBF24',
  Minor: '#00D9FF',
  Medium: '#00D9FF',
  Intact: '#4ADE80',
  Low: '#4ADE80',
  Unknown: '#94A3B8',
};

export interface MapLayerGroups {
  tile?: L.TileLayer;
  grid?: L.GridLayer;
  zones?: L.LayerGroup;
  roads?: L.LayerGroup;
  routes?: L.LayerGroup;
  facilities?: L.LayerGroup;
  detections?: L.LayerGroup;
  uploaded?: L.LayerGroup;
}

export function createOfflineGridLayer(): L.GridLayer {
  const OfflineGrid = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#070B14';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(0, 217, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
        for (let i = 64; i < size.x; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, size.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i);
          ctx.lineTo(size.x, i);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.font = '10px monospace';
        ctx.fillText(`Z${coords.z} ${coords.x}:${coords.y}`, 6, 14);
      }
      return tile;
    },
  });

  return new (OfflineGrid as unknown as { new (): L.GridLayer })();
}

export function renderZonesLayer(
  layer: L.LayerGroup,
  populationZones: PopulationZone[],
  priorityZones: PriorityZone[]
): void {
  const priorityById = new Map(priorityZones.map((p) => [p.zone_id, p]));
  for (const z of populationZones) {
    if (z.polygon.length < 3) continue;
    const p = priorityById.get(z.id);
    const color = SEVERITY_HEX[p?.classification ?? 'Medium'] ?? '#00D9FF';
    const poly = L.polygon(z.polygon, {
      color,
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.14,
    });
    const popupEl = document.createElement('div');
    const titleEl = document.createElement('strong');
    titleEl.textContent = z.name;
    const descEl = document.createElement('div');
    descEl.style.fontSize = '12px';
    descEl.style.marginTop = '4px';
    descEl.textContent = p
      ? `Rank #${p.priority_rank} (${p.classification}, ${p.priority_score}/100) · Feasibility: ${p.operational_feasibility}`
      : z.description;
    popupEl.append(titleEl, descEl);
    poly.bindPopup(popupEl);
    poly.addTo(layer);
  }
}

export function renderRoadsLayer(layer: L.LayerGroup, roadSegments: RoadSegment[]): void {
  for (const seg of roadSegments) {
    const color =
      seg.status === 'blocked'
        ? '#F87171'
        : seg.status === 'unknown'
        ? '#FBBF24'
        : '#14B8A6';
    const line = L.polyline(seg.coordinates, {
      color,
      weight: seg.status === 'blocked' ? 5 : 3.5,
      dashArray: seg.status === 'unknown' ? '6 6' : undefined,
      opacity: 0.9,
    });
    const popupEl = document.createElement('div');
    const titleEl = document.createElement('strong');
    titleEl.textContent = `${seg.name} (${seg.status.toUpperCase()})`;
    const noteEl = document.createElement('div');
    noteEl.style.fontSize = '12px';
    noteEl.textContent = seg.hazardNote || `${seg.distanceMeters} m corridor`;
    popupEl.append(titleEl, noteEl);
    line.bindPopup(popupEl);
    line.addTo(layer);
  }
}

export function renderSimulatedRoutesLayer(
  layer: L.LayerGroup,
  facilities: Facility[],
  priorityZones: PriorityZone[],
  roadNodes: RoadNode[],
  roadSegments: RoadSegment[]
): void {
  const depot = facilities.find((f) => f.type === 'depot') ?? facilities[0];
  if (!depot) return;
  for (const pz of priorityZones) {
    if (pz.centroid_lat === null || pz.centroid_lon === null) continue;
    const res = evaluateRoadAccessibility(
      depot.lat,
      depot.lon,
      pz.centroid_lat,
      pz.centroid_lon,
      roadNodes,
      roadSegments,
      { strictVerifiedOnly: true }
    );
    if (res.feasible && res.pathCoordinates.length >= 2) {
      L.polyline(res.pathCoordinates, {
        color: '#00D9FF',
        weight: 2.5,
        dashArray: '4 5',
        opacity: 0.95,
      }).addTo(layer);
    }
  }
}

export function renderFacilitiesLayer(layer: L.LayerGroup, facilities: Facility[]): void {
  for (const fac of facilities) {
    const badgeLetter =
      fac.type === 'hospital' ? 'H' : fac.type === 'shelter' ? 'S' : 'D';
    const bg =
      fac.type === 'hospital'
        ? '#14B8A6'
        : fac.type === 'shelter'
        ? '#00D9FF'
        : '#FBBF24';
    const icon = L.divIcon({
      className: '',
      html: `<div style="width:24px;height:24px;border-radius:6px;background:${bg};color:#070B14;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #070B14;">${badgeLetter}</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
    const marker = L.marker([fac.lat, fac.lon], { icon });
    const popupEl = document.createElement('div');
    const titleEl = document.createElement('strong');
    titleEl.textContent = fac.name;
    const metaEl = document.createElement('div');
    metaEl.style.fontSize = '12px';
    metaEl.textContent = `${fac.type.toUpperCase()} · Status: ${fac.operationalStatus}${fac.capacity ? ` · Cap: ${fac.capacity}` : ''}`;
    popupEl.append(titleEl, metaEl);
    marker.bindPopup(popupEl);
    marker.addTo(layer);
  }
}

export function renderDetectionsLayer(
  layer: L.LayerGroup,
  detections: CombinedDetectionRecord[],
  selectedDetectionId: string | null,
  onSelectDetection: (id: string) => void
): void {
  for (const det of detections) {
    if (det.latitude === null || det.longitude === null) continue;
    const isSelected = det.detection_id === selectedDetectionId;
    const color = SEVERITY_HEX[det.damage_severity] ?? '#CBD5E1';
    const circle = L.circleMarker([det.latitude, det.longitude], {
      radius: isSelected ? 10 : 7,
      color: isSelected ? '#FFFFFF' : '#070B14',
      weight: isSelected ? 2.5 : 1.5,
      fillColor: color,
      fillOpacity: 0.92,
    });
    const popupEl = document.createElement('div');
    const titleEl = document.createElement('strong');
    titleEl.textContent = `${det.detection_id} · ${det.object_class}`;
    const detailEl = document.createElement('div');
    detailEl.style.fontSize = '12px';
    detailEl.textContent = `Damage: ${det.damage_severity} · ${det.sensor_modality} · (${det.latitude.toFixed(5)}, ${det.longitude.toFixed(5)})`;
    popupEl.append(titleEl, detailEl);
    circle.bindPopup(popupEl);
    circle.on('click', () => onSelectDetection(det.detection_id));
    circle.addTo(layer);
  }
}
