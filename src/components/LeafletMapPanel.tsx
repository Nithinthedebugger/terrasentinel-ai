import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, Search } from 'lucide-react';
import type {
  CombinedDetectionRecord,
  Facility,
  PopulationZone,
  PriorityZone,
  RoadNode,
  RoadSegment,
} from '../types/domain';
import { evaluateRoadAccessibility } from '../georeferencing/routing';
import { SeverityLabel } from './SeverityBadge';

interface LeafletMapPanelProps {
  center: [number, number];
  zoom: number;
  detections: CombinedDetectionRecord[];
  roadNodes: RoadNode[];
  roadSegments: RoadSegment[];
  facilities: Facility[];
  populationZones: PopulationZone[];
  priorityZones: PriorityZone[];
  uploadedGeoPoints?: Array<{ id: string; label: string; lat: number; lon: number }>;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  enableOnlineTiles: boolean;
  heightClass?: string;
}

const SEVERITY_HEX: Record<string, string> = {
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

export const LeafletMapPanel: React.FC<LeafletMapPanelProps> = ({
  center,
  zoom,
  detections,
  roadNodes,
  roadSegments,
  facilities,
  populationZones,
  priorityZones,
  uploadedGeoPoints = [],
  selectedDetectionId,
  onSelectDetection,
  enableOnlineTiles,
  heightClass = 'h-[400px]',
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    tile?: L.TileLayer;
    grid?: L.GridLayer;
    zones?: L.LayerGroup;
    roads?: L.LayerGroup;
    routes?: L.LayerGroup;
    facilities?: L.LayerGroup;
    detections?: L.LayerGroup;
    uploaded?: L.LayerGroup;
  }>({});

  const [showDetections, setShowDetections] = useState(true);
  const [showRoads, setShowRoads] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showFacilities, setShowFacilities] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const filteredDetections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return detections.filter((d) => {
      if (severityFilter !== 'ALL' && d.damage_severity !== severityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.detection_id.toLowerCase().includes(q) ||
        d.object_class.toLowerCase().includes(q) ||
        d.sensor_modality.toLowerCase().includes(q) ||
        d.visual_evidence.toLowerCase().includes(q)
      );
    });
  }, [detections, searchQuery, severityFilter]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center,
      zoom,
      zoomControl: true,
      attributionControl: false,
    });

    // Built-in offline calibrated aerospace grid layer (no external network requests)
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

    const gridLayer = new (OfflineGrid as unknown as { new (): L.GridLayer })();
    gridLayer.addTo(map);

    layersRef.current = {
      grid: gridLayer,
      zones: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      facilities: L.layerGroup().addTo(map),
      detections: L.layerGroup().addTo(map),
      uploaded: L.layerGroup().addTo(map),
    };

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layersRef.current = {};
    };
  }, []);

  // Recenter when scenario changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView(center, zoom, { animate: false });
  }, [center, zoom]);

  // Optional online tiles toggle
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (layersRef.current.tile) {
      map.removeLayer(layersRef.current.tile);
      layersRef.current.tile = undefined;
    }
    if (enableOnlineTiles) {
      const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        opacity: 0.45,
      });
      osm.addTo(map);
      layersRef.current.tile = osm;
    }
  }, [enableOnlineTiles]);

  // Render vector layers
  useEffect(() => {
    const layers = layersRef.current;
    if (!layers.zones || !layers.roads || !layers.routes || !layers.facilities || !layers.detections || !layers.uploaded) {
      return;
    }

    layers.zones.clearLayers();
    layers.roads.clearLayers();
    layers.routes.clearLayers();
    layers.facilities.clearLayers();
    layers.detections.clearLayers();
    layers.uploaded.clearLayers();

    if (showZones) {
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
        poly.addTo(layers.zones);
      }
    }

    if (showRoads) {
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
        line.addTo(layers.roads);
      }
    }

    if (showRoutes) {
      const depot = facilities.find((f) => f.type === 'depot') ?? facilities[0];
      if (depot) {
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
            }).addTo(layers.routes);
          }
        }
      }
    }

    if (showFacilities) {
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
        marker.addTo(layers.facilities);
      }
    }

    if (showDetections) {
      for (const det of filteredDetections) {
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
        circle.addTo(layers.detections);
      }
    }

    for (const pt of uploadedGeoPoints) {
      const marker = L.circleMarker([pt.lat, pt.lon], {
        radius: 7,
        color: '#00D9FF',
        weight: 2,
        fillColor: '#101827',
        fillOpacity: 1,
      });
      const popupEl = document.createElement('div');
      popupEl.textContent = `${pt.id}: ${pt.label}`;
      marker.bindPopup(popupEl);
      marker.addTo(layers.uploaded);
    }
  }, [
    showZones,
    showRoads,
    showRoutes,
    showFacilities,
    showDetections,
    filteredDetections,
    populationZones,
    priorityZones,
    roadNodes,
    roadSegments,
    facilities,
    uploadedGeoPoints,
    selectedDetectionId,
    onSelectDetection,
  ]);

  return (
    <div className="space-y-3">
      {/* Map toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#CBD5E1] absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search detection ID or class"
              aria-label="Search map detections"
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-700 text-xs text-[#F8FAFC] placeholder:text-slate-400"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter map detections by damage severity"
            className="bg-[#070B14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-[#F8FAFC]"
          >
            <option value="ALL">All Severities</option>
            <option value="Destroyed">Destroyed</option>
            <option value="Major">Major</option>
            <option value="Minor">Minor</option>
            <option value="Intact">Intact</option>
            <option value="Unknown">Unknown</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Detections', state: showDetections, toggle: () => setShowDetections((v) => !v) },
            { label: 'Roads', state: showRoads, toggle: () => setShowRoads((v) => !v) },
            { label: 'Zones', state: showZones, toggle: () => setShowZones((v) => !v) },
            { label: 'Facilities', state: showFacilities, toggle: () => setShowFacilities((v) => !v) },
            { label: 'Sim Routes', state: showRoutes, toggle: () => setShowRoutes((v) => !v) },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={item.state}
              onClick={item.toggle}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                item.state
                  ? 'bg-[#00D9FF]/15 border-[#00D9FF]/60 text-[#F8FAFC]'
                  : 'bg-[#070B14] border-slate-800 text-[#CBD5E1]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.setView(center, zoom)}
            aria-label="Reset map zoom and center"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#070B14] border border-slate-700 hover:border-[#00D9FF] text-[#CBD5E1] hover:text-[#F8FAFC]"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Center</span>
          </button>
        </div>
      </div>

      {/* Map canvas */}
      <div
        ref={mapContainerRef}
        data-testid="leaflet-map-container"
        className={`w-full ${heightClass} rounded-xl border border-slate-800 overflow-hidden`}
        role="region"
        aria-label="Interactive geospatial disaster map"
      />

      {/* Risk & Corridor Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#CBD5E1] px-1">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F87171]" aria-hidden="true" />
            <span>Destroyed / Blocked</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FBBF24]" aria-hidden="true" />
            <span>Major / Unknown Road</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00D9FF]" aria-hidden="true" />
            <span>Minor / Simulated Route</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6]" aria-hidden="true" />
            <span>Open Road / Hospital (H)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#4ADE80]" aria-hidden="true" />
            <span>Intact</span>
          </span>
        </div>
        <span className="font-mono tabular-nums text-[11px]">
          {enableOnlineTiles ? 'Vector + OSM Tiles' : 'Offline Vector Grid Mode'}
        </span>
      </div>

      {/* Accessible Geographic Alternative Table (synchronized selection) */}
      <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#070B14]/70">
        <table className="w-full text-left border-collapse text-xs">
          <caption className="sr-only">
            Accessible geographic detection coordinates and severity table synchronized with map markers
          </caption>
          <thead>
            <tr className="border-b border-slate-800 text-[#CBD5E1] bg-[#101827]">
              <th scope="col" className="py-2.5 px-3 font-medium">ID</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Class</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Damage</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Modality</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Latitude</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Longitude</th>
              <th scope="col" className="py-2.5 px-3 font-medium">Telemetry</th>
            </tr>
          </thead>
          <tbody>
            {filteredDetections.map((det) => {
              const selected = det.detection_id === selectedDetectionId;
              return (
                <tr
                  key={det.detection_id}
                  className={`border-b border-slate-800/70 transition-colors ${
                    selected ? 'bg-[#00D9FF]/12' : 'hover:bg-slate-900/60'
                  }`}
                >
                  <td className="py-2 px-3 font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDetection(det.detection_id);
                        if (det.latitude !== null && det.longitude !== null) {
                          mapInstanceRef.current?.panTo([det.latitude, det.longitude]);
                        }
                      }}
                      className="text-[#00D9FF] hover:underline font-medium text-left"
                    >
                      {det.detection_id}
                    </button>
                  </td>
                  <td className="py-2 px-3 capitalize text-[#F8FAFC]">{det.object_class.replace('_', ' ')}</td>
                  <td className="py-2 px-3">
                    <SeverityLabel level={det.damage_severity} />
                  </td>
                  <td className="py-2 px-3 text-[#CBD5E1]">{det.sensor_modality}</td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[#F8FAFC]">
                    {det.latitude !== null ? det.latitude.toFixed(6) : 'null'}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[#F8FAFC]">
                    {det.longitude !== null ? det.longitude.toFixed(6) : 'null'}
                  </td>
                  <td className="py-2 px-3 font-mono text-[#CBD5E1]">{det.telemetry_status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
