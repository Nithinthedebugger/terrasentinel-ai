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
import { GeospatialDetectionTable } from './GeospatialDetectionTable';
import {
  createOfflineGridLayer,
  type MapLayerGroups,
  renderDetectionsLayer,
  renderFacilitiesLayer,
  renderRoadsLayer,
  renderSimulatedRoutesLayer,
  renderZonesLayer,
} from './mapLayers';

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
  const initialViewRef = useRef<{ center: [number, number]; zoom: number }>({ center, zoom });
  const layersRef = useRef<MapLayerGroups>({});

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

  // Initialize Leaflet map once with initialViewRef (recenter handled in separate effect)
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: initialViewRef.current.center,
      zoom: initialViewRef.current.zoom,
      zoomControl: true,
      attributionControl: false,
    });

    const gridLayer = createOfflineGridLayer();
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

  // Render vector layers cleanly
  useEffect(() => {
    const layers = layersRef.current;
    if (
      !layers.zones ||
      !layers.roads ||
      !layers.routes ||
      !layers.facilities ||
      !layers.detections ||
      !layers.uploaded
    ) {
      return;
    }

    layers.zones.clearLayers();
    layers.roads.clearLayers();
    layers.routes.clearLayers();
    layers.facilities.clearLayers();
    layers.detections.clearLayers();
    layers.uploaded.clearLayers();

    if (showZones) {
      renderZonesLayer(layers.zones, populationZones, priorityZones);
    }
    if (showRoads) {
      renderRoadsLayer(layers.roads, roadSegments);
    }
    if (showRoutes) {
      renderSimulatedRoutesLayer(layers.routes, facilities, priorityZones, roadNodes, roadSegments);
    }
    if (showFacilities) {
      renderFacilitiesLayer(layers.facilities, facilities);
    }
    if (showDetections) {
      renderDetectionsLayer(layers.detections, filteredDetections, selectedDetectionId, onSelectDetection);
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
              className="pl-8 pr-3 py-1.5 min-h-[34px] rounded-lg bg-[#070B14] border border-slate-500 text-xs text-[#F8FAFC] placeholder:text-slate-400"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter map detections by damage severity"
            className="bg-[#070B14] border border-slate-500 rounded-lg px-2.5 py-1.5 min-h-[34px] text-xs text-[#F8FAFC]"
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
              className={`px-2.5 py-1 min-h-[32px] rounded-md text-xs font-medium border transition-colors ${
                item.state
                  ? 'bg-[#00D9FF]/15 border-[#00D9FF]/60 text-[#F8FAFC]'
                  : 'bg-[#070B14] border-slate-600 text-[#CBD5E1]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.setView(center, zoom)}
            aria-label="Reset map zoom and center"
            className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[32px] rounded-md text-xs font-medium bg-[#070B14] border border-slate-500 hover:border-[#00D9FF] text-[#CBD5E1] hover:text-[#F8FAFC]"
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
          {enableOnlineTiles ? 'Vector + OSM Tiles (Simulated Layer)' : 'Offline Vector Grid (Simulated Demo GIS)'}
        </span>
      </div>

      <GeospatialDetectionTable
        detections={filteredDetections}
        selectedDetectionId={selectedDetectionId}
        onSelectDetectionRow={(det) => {
          onSelectDetection(det.detection_id);
          if (det.latitude !== null && det.longitude !== null) {
            mapInstanceRef.current?.panTo([det.latitude, det.longitude]);
          }
        }}
      />
    </div>
  );
};
