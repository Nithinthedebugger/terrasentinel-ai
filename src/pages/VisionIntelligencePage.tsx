import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause } from 'lucide-react';
import { UploadDropzone } from '../components/UploadDropzone';
import { SeverityLabel } from '../components/SeverityBadge';
import type { UploadedMediaState } from '../hooks/useTerraSentinelState';
import type {
  CombinedDetectionRecord,
  ObjectClass,
  OperationMode,
  ScenarioDataset,
  SensorModality,
} from '../types/domain';
import { renderSensorModalityToCanvas } from '../vision/videoProcessor';

interface VisionIntelligencePageProps {
  scenario: ScenarioDataset;
  mode: OperationMode;
  detections: CombinedDetectionRecord[];
  uploadedMedia: UploadedMediaState;
  onSelectVideoFrame: (idx: number) => void;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  selectedModality: SensorModality;
  onSelectModality: (m: SensorModality) => void;
  userConsentedToExternalAi: boolean;
  onToggleConsent: (checked: boolean) => void;
  onFileUpload: (file: File) => Promise<void>;
  onClearOverrides: () => void;
  uploadStatusMsg: string | null;
  uploadErrorMsg: string | null;
  hasUploadedOverrides: boolean;
  onRunPipeline: () => void;
}

const BOX_COLORS: Record<ObjectClass, string> = {
  person: '#00D9FF',
  vehicle: '#FBBF24',
  building: '#14B8A6',
  road_blockage: '#F87171',
};

export const VisionIntelligencePage: React.FC<VisionIntelligencePageProps> = ({
  scenario,
  mode,
  detections,
  uploadedMedia,
  onSelectVideoFrame,
  selectedDetectionId,
  onSelectDetection,
  selectedModality,
  onSelectModality,
  userConsentedToExternalAi,
  onToggleConsent,
  onFileUpload,
  onClearOverrides,
  uploadStatusMsg,
  uploadErrorMsg,
  hasUploadedOverrides,
  onRunPipeline,
}) => {
  const [viewFeed, setViewFeed] = useState<'post-optical' | 'uav' | 'sar' | 'hyperspectral'>('post-optical');
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [compareSlider, setCompareSlider] = useState(0); // 0 = full post-disaster, 100 = full pre-disaster simulation
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [classFilter, setClassFilter] = useState<'all' | ObjectClass>('all');
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);

  const preCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sensorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeVideoFrame =
    uploadedMedia.video && uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
      ? uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
      : null;

  const activeImageSrc =
    uploadedMedia.image?.dataUrl ??
    activeVideoFrame?.dataUrl ??
    (viewFeed === 'uav' ? scenario.uavImageUrl : scenario.postImageUrl);

  const imgWidth =
    uploadedMedia.image?.width ?? activeVideoFrame?.width ?? scenario.imageWidth;
  const imgHeight =
    uploadedMedia.image?.height ?? activeVideoFrame?.height ?? scenario.imageHeight;

  // Render synthetic pre-disaster comparison & SAR/Hyperspectral canvas views locally
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (preCanvasRef.current) {
        renderSensorModalityToCanvas(img, preCanvasRef.current, 'pre-disaster');
      }
      if (sensorCanvasRef.current && (viewFeed === 'sar' || viewFeed === 'hyperspectral')) {
        renderSensorModalityToCanvas(
          img,
          sensorCanvasRef.current,
          viewFeed === 'sar' ? 'SAR' : 'Hyperspectral'
        );
      }
    };
    img.src = activeImageSrc;
  }, [activeImageSrc, viewFeed]);

  // UAV sampled frame playback timer
  useEffect(() => {
    if (!isVideoPlaying || !uploadedMedia.video || uploadedMedia.video.frames.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      const next =
        (uploadedMedia.activeVideoFrameIdx + 1) % uploadedMedia.video!.frames.length;
      onSelectVideoFrame(next);
    }, 900);
    return () => clearInterval(timer);
  }, [isVideoPlaying, uploadedMedia.video, uploadedMedia.activeVideoFrameIdx, onSelectVideoFrame]);

  const filteredDetections = detections.filter(
    (d) => classFilter === 'all' || d.object_class === classFilter
  );
  const selectedDetection =
    detections.find((d) => d.detection_id === selectedDetectionId) ?? filteredDetections[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">Vision Intelligence Lab</h1>
          <p className="text-xs text-[#CBD5E1] mt-0.5">
            {uploadedMedia.image || activeVideoFrame
              ? 'Viewing user-uploaded media · Bounding boxes validated against frame dimensions'
              : 'Viewing Illustrative Synthetic EO Imagery (Demo Fixture) · Not genuine satellite downlinks'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRunPipeline}
          className="px-4 py-2 rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF] transition-colors"
        >
          Analyze Active Feed
        </button>
      </div>

      <UploadDropzone
        mode={mode}
        selectedModality={selectedModality}
        onSelectModality={onSelectModality}
        userConsentedToExternalAi={userConsentedToExternalAi}
        onToggleConsent={onToggleConsent}
        onFileUpload={onFileUpload}
        onClearOverrides={onClearOverrides}
        uploadStatusMsg={uploadStatusMsg}
        uploadErrorMsg={uploadErrorMsg}
        hasUploadedOverrides={hasUploadedOverrides}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Imagery Workspace */}
        <section
          aria-labelledby="imagery-viewer-heading"
          className="xl:col-span-8 bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="imagery-viewer-heading" className="text-base font-semibold text-[#F8FAFC]">
              Multimodal Imagery &amp; Annotation Viewer
            </h2>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sensor view mode">
              {[
                { id: 'post-optical', label: 'Optical Satellite' },
                { id: 'uav', label: 'UAV Frame' },
                { id: 'sar', label: 'SAR Backscatter' },
                { id: 'hyperspectral', label: 'Hyperspectral' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={viewFeed === tab.id}
                  onClick={() => setViewFeed(tab.id as typeof viewFeed)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border ${
                    viewFeed === tab.id
                      ? 'bg-[#00D9FF]/15 border-[#00D9FF]/60 text-[#F8FAFC]'
                      : 'bg-[#070B14] border-slate-800 text-[#CBD5E1]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={showAnnotations}
                onClick={() => setShowAnnotations((v) => !v)}
                className={`px-3 py-1.5 rounded-lg border font-medium ${
                  showAnnotations
                    ? 'bg-[#14B8A6]/20 border-[#14B8A6] text-[#F8FAFC]'
                    : 'bg-[#070B14] border-slate-700 text-[#CBD5E1]'
                }`}
              >
                {showAnnotations ? 'Annotations: Visible' : 'Annotations: Hidden'}
              </button>

              <label htmlFor="vision-class-filter" className="sr-only">
                Filter detections by object class
              </label>
              <select
                id="vision-class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value as 'all' | ObjectClass)}
                className="bg-[#070B14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-[#F8FAFC]"
              >
                <option value="all">All Classes ({detections.length})</option>
                <option value="person">Person</option>
                <option value="vehicle">Vehicle</option>
                <option value="building">Building</option>
                <option value="road_blockage">Road Blockage</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out imagery"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                className="p-1.5 rounded bg-[#070B14] border border-slate-700 text-[#CBD5E1] hover:text-[#F8FAFC]"
              >
                <ZoomOut className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="font-mono tabular-nums text-[#F8FAFC] w-12 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in imagery"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 rounded bg-[#070B14] border border-slate-700 text-[#CBD5E1] hover:text-[#F8FAFC]"
              >
                <ZoomIn className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reset imagery zoom and pan"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="p-1.5 rounded bg-[#070B14] border border-slate-700 text-[#CBD5E1] hover:text-[#F8FAFC]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Interactive Canvas + SVG Bounding Boxes */}
          <div className="relative w-full aspect-video bg-[#070B14] border border-slate-800 rounded-xl overflow-hidden">
            <div
              className="w-full h-full origin-center transition-transform duration-150"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              {/* Post-disaster image or SAR/Hyperspectral rendered canvas */}
              <img
                src={activeImageSrc}
                alt={`${scenario.name} ${viewFeed} observation`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover select-none"
              />

              {(viewFeed === 'sar' || viewFeed === 'hyperspectral') && (
                <canvas
                  ref={sensorCanvasRef}
                  width={640}
                  height={360}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  aria-label={`Synthetic ${viewFeed} visualization`}
                />
              )}

              {/* Pre-disaster comparison wipe */}
              <div
                className="absolute inset-y-0 left-0 overflow-hidden pointer-events-none border-r-2 border-[#00D9FF]"
                style={{ width: `${compareSlider}%` }}
              >
                <canvas
                  ref={preCanvasRef}
                  width={640}
                  height={360}
                  className="w-full h-full object-cover"
                  style={{ width: '100vw', maxWidth: 'none' }}
                />
              </div>

              {/* Bounding box overlay */}
              {showAnnotations && (
                <svg
                  viewBox={`0 0 ${imgWidth} ${imgHeight}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full"
                >
                  {filteredDetections.map((det) => {
                    const [bx, by, bw, bh] = det.bounding_box;
                    const color = BOX_COLORS[det.object_class];
                    const isSelected = det.detection_id === selectedDetection?.detection_id;
                    return (
                      <g
                        key={det.detection_id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Select detection ${det.detection_id}, ${det.object_class}, damage ${det.damage_severity}`}
                        onClick={() => onSelectDetection(det.detection_id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectDetection(det.detection_id);
                          }
                        }}
                        className="cursor-pointer"
                      >
                        <rect
                          x={bx}
                          y={by}
                          width={bw}
                          height={bh}
                          fill={isSelected ? `${color}30` : 'transparent'}
                          stroke={isSelected ? '#FFFFFF' : color}
                          strokeWidth={isSelected ? 4 : 2.5}
                        />
                        <rect
                          x={bx}
                          y={Math.max(0, by - 22)}
                          width={Math.min(220, Math.max(120, det.object_class.length * 10 + 70))}
                          height={20}
                          fill="#070B14"
                          fillOpacity="0.88"
                        />
                        <text
                          x={bx + 5}
                          y={Math.max(14, by - 7)}
                          fill={color}
                          fontSize="13"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {det.detection_id} · {det.object_class}
                          {det.confidence !== null ? ` (${Math.round(det.confidence * 100)}%)` : ''}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>
          </div>

          {/* Before / After Comparison Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#CBD5E1]">
              <label htmlFor="before-after-slider" className="font-medium">
                Before / After Comparison Wipe (Simulated Pre-Event Reference vs Post-Event)
              </label>
              <span className="font-mono tabular-nums">{compareSlider}% Pre-Event</span>
            </div>
            <input
              id="before-after-slider"
              type="range"
              min={0}
              max={100}
              value={compareSlider}
              onChange={(e) => setCompareSlider(Number(e.target.value))}
              className="w-full accent-[#00D9FF]"
            />
          </div>

          {/* UAV Video Frame Playback Strip */}
          {uploadedMedia.video && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F8FAFC]">
                  UAV Sampled Frames ({uploadedMedia.video.frames.length})
                </span>
                <button
                  type="button"
                  onClick={() => setIsVideoPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-slate-800 text-xs text-[#F8FAFC]"
                >
                  {isVideoPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Sampled Frames</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {uploadedMedia.video.frames.map((fr) => (
                  <button
                    key={fr.frameIndex}
                    type="button"
                    onClick={() => onSelectVideoFrame(fr.frameIndex)}
                    className={`shrink-0 rounded-lg border p-1 text-left ${
                      fr.frameIndex === uploadedMedia.activeVideoFrameIdx
                        ? 'border-[#00D9FF] bg-[#00D9FF]/10'
                        : 'border-slate-800 bg-[#070B14]'
                    }`}
                  >
                    <img
                      src={fr.dataUrl}
                      alt={`UAV frame at ${fr.timestampSec}s`}
                      className="w-24 h-14 object-cover rounded"
                    />
                    <span className="block text-[11px] font-mono tabular-nums text-[#CBD5E1] mt-1">
                      t={fr.timestampSec}s
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Detection Details & Sensor Metadata */}
        <aside
          aria-labelledby="detection-detail-heading"
          className="xl:col-span-4 space-y-5"
        >
          <div className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
            <h2 id="detection-detail-heading" className="text-base font-semibold text-[#F8FAFC]">
              Detection Inspection
            </h2>
            {selectedDetection ? (
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Detection ID</dt>
                  <dd className="font-mono text-[#00D9FF] font-semibold">{selectedDetection.detection_id}</dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Object Class</dt>
                  <dd className="capitalize text-[#F8FAFC] font-medium">{selectedDetection.object_class.replace('_', ' ')}</dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Damage Severity</dt>
                  <dd><SeverityLabel level={selectedDetection.damage_severity} /></dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Confidence</dt>
                  <dd className="font-mono tabular-nums text-[#F8FAFC]">
                    {selectedDetection.confidence !== null
                      ? `${Math.round(selectedDetection.confidence * 100)}%`
                      : 'null (uncertain)'}
                  </dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Bounding Box [x,y,w,h]</dt>
                  <dd className="font-mono tabular-nums text-[#F8FAFC]">
                    [{selectedDetection.bounding_box.map((v) => Math.round(v)).join(', ')}]
                  </dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Sensor Modality</dt>
                  <dd className="text-[#F8FAFC]">{selectedDetection.sensor_modality}</dd>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <dt className="text-[#CBD5E1]">Timestamp</dt>
                  <dd className="font-mono tabular-nums text-[#CBD5E1]">{selectedDetection.timestamp}</dd>
                </div>
                <div className="pt-1">
                  <dt className="text-[#CBD5E1] mb-1">Visual Evidence</dt>
                  <dd className="text-[#F8FAFC] leading-relaxed">{selectedDetection.visual_evidence}</dd>
                </div>
                <div className="pt-1">
                  <dt className="text-[#CBD5E1] mb-1">Uncertainty &amp; Engineering Caveat</dt>
                  <dd className="text-[#FBBF24] leading-relaxed">{selectedDetection.uncertainty_notes}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-[#CBD5E1]">No detections match current filter.</p>
            )}
          </div>

          <div className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#F8FAFC]">Sensor Feed Metadata</h2>
            <ul className="space-y-2.5 text-xs">
              {scenario.sensorMetadata.map((meta) => (
                <li key={meta.modality} className="border-b border-slate-800 pb-2 last:border-b-0">
                  <div className="flex justify-between font-medium text-[#F8FAFC]">
                    <span>{meta.modality} · {meta.platform}</span>
                    <span className="font-mono tabular-nums text-[#00D9FF]">
                      {meta.resolutionMeters !== null ? `${meta.resolutionMeters}m GSD` : 'N/A'}
                    </span>
                  </div>
                  <p className="text-[#CBD5E1] mt-0.5">{meta.spectralBands} · {meta.notes}</p>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
