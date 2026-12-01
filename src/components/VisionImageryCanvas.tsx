import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { buildDetectionsCsv, triggerBrowserDownload } from '../exporters/exportGenerators';
import type { UploadedMediaState } from '../hooks/useTerraSentinelState';
import type { CombinedDetectionRecord, ObjectClass, ScenarioDataset } from '../types/domain';
import { renderSensorModalityToCanvas } from '../vision/videoProcessor';

interface VisionImageryCanvasProps {
  scenario: ScenarioDataset;
  detections: CombinedDetectionRecord[];
  uploadedMedia: UploadedMediaState;
  onSelectVideoFrame: (idx: number) => void;
  onUploadPreDisasterImage: (file: File) => Promise<void>;
  onClearPreDisasterImage: () => void;
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
}

const BOX_COLORS: Record<ObjectClass, string> = {
  person: '#00D9FF',
  vehicle: '#FBBF24',
  building: '#14B8A6',
  road_blockage: '#F87171',
};

export const VisionImageryCanvas: React.FC<VisionImageryCanvasProps> = ({
  scenario,
  detections,
  uploadedMedia,
  onSelectVideoFrame,
  onUploadPreDisasterImage,
  onClearPreDisasterImage,
  selectedDetectionId,
  onSelectDetection,
}) => {
  const [viewFeed, setViewFeed] = useState<'post-optical' | 'uav' | 'sar' | 'hyperspectral'>('post-optical');
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [compareSlider, setCompareSlider] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [classFilter, setClassFilter] = useState<'all' | ObjectClass>('all');
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);

  const preCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sensorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const preInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (uploadedMedia.preDisasterImage && viewFeed !== 'sar' && viewFeed !== 'hyperspectral') {
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (preCanvasRef.current && !uploadedMedia.preDisasterImage) {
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
  }, [activeImageSrc, viewFeed, uploadedMedia.preDisasterImage]);

  useEffect(() => {
    if (!isVideoPlaying || !uploadedMedia.video || uploadedMedia.video.frames.length <= 1) {
      return;
    }
    const frameCount = uploadedMedia.video.frames.length;
    const timer = setInterval(() => {
      const next = (uploadedMedia.activeVideoFrameIdx + 1) % frameCount;
      onSelectVideoFrame(next);
    }, 900);
    return () => clearInterval(timer);
  }, [isVideoPlaying, uploadedMedia.video, uploadedMedia.activeVideoFrameIdx, onSelectVideoFrame]);

  const filteredDetections = detections.filter(
    (d) => classFilter === 'all' || d.object_class === classFilter
  );

  const modalityProvenanceLabel =
    viewFeed === 'sar' || viewFeed === 'hyperspectral'
      ? 'Metadata & Canvas Simulation (No raw GeoTIFF/HDF5 parser)'
      : activeVideoFrame
      ? 'Client-Side Sampled UAV Frame (HTML5 Canvas)'
      : uploadedMedia.image
      ? 'User-Uploaded Validated Imagery'
      : 'Illustrative Synthetic EO Fixture';

  return (
    <section
      aria-labelledby="imagery-viewer-heading"
      className="xl:col-span-8 bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="imagery-viewer-heading" className="text-base font-semibold text-[#F8FAFC]">
            Multimodal Imagery &amp; Annotation Viewer
          </h2>
          <p className="text-[11px] font-mono text-[#00D9FF] mt-0.5">
            Feed Provenance: {modalityProvenanceLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sensor view mode">
          {[
            { id: 'post-optical', label: 'Optical Satellite' },
            { id: 'uav', label: 'UAV Frame' },
            { id: 'sar', label: 'SAR (Simulated)' },
            { id: 'hyperspectral', label: 'Hyperspectral (Simulated)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={viewFeed === tab.id}
              onClick={() => setViewFeed(tab.id as typeof viewFeed)}
              className={`px-2.5 py-1 min-h-[32px] rounded text-xs font-medium border ${
                viewFeed === tab.id
                  ? 'bg-[#00D9FF]/15 border-[#00D9FF]/60 text-[#F8FAFC]'
                  : 'bg-[#070B14] border-slate-600 text-[#CBD5E1]'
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
            className={`px-3 py-1.5 min-h-[34px] rounded-lg border font-medium ${
              showAnnotations
                ? 'bg-[#14B8A6]/20 border-[#14B8A6] text-[#F8FAFC]'
                : 'bg-[#070B14] border-slate-500 text-[#CBD5E1]'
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
            className="bg-[#070B14] border border-slate-500 rounded-lg px-2.5 py-1.5 min-h-[34px] text-[#F8FAFC]"
          >
            <option value="all">All Classes ({detections.length})</option>
            <option value="person">Person</option>
            <option value="vehicle">Vehicle</option>
            <option value="building">Building</option>
            <option value="road_blockage">Road Blockage</option>
          </select>

          <input
            ref={preInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            className="sr-only"
            aria-label="Upload pre-disaster reference image for before and after comparison"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onUploadPreDisasterImage(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => preInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#070B14] border border-slate-500 hover:border-[#00D9FF] text-[#F8FAFC]"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stage Pre-Disaster Image</span>
          </button>
          {uploadedMedia.preDisasterImage && (
            <button
              type="button"
              onClick={onClearPreDisasterImage}
              aria-label="Clear uploaded pre-disaster image"
              className="inline-flex items-center gap-1 px-2 py-1.5 min-h-[34px] rounded-lg bg-slate-800 border border-slate-600 text-[#CBD5E1] hover:text-[#F8FAFC]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Baseline</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Zoom out imagery"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded bg-[#070B14] border border-slate-500 text-[#CBD5E1] hover:text-[#F8FAFC]"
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
            className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded bg-[#070B14] border border-slate-500 text-[#CBD5E1] hover:text-[#F8FAFC]"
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
            className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded bg-[#070B14] border border-slate-500 text-[#CBD5E1] hover:text-[#F8FAFC]"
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
            {uploadedMedia.preDisasterImage ? (
              <img
                src={uploadedMedia.preDisasterImage.dataUrl}
                alt="User uploaded pre-disaster reference observation"
                className="h-full object-cover"
                style={{ width: '100vw', maxWidth: 'none' }}
              />
            ) : (
              <canvas
                ref={preCanvasRef}
                width={640}
                height={360}
                className="w-full h-full object-cover"
                style={{ width: '100vw', maxWidth: 'none' }}
              />
            )}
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
                const isSelected = det.detection_id === selectedDetectionId;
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
                    className="cursor-pointer focus:outline-none"
                  >
                    {isSelected && (
                      <rect
                        x={Math.max(0, bx - 4)}
                        y={Math.max(0, by - 4)}
                        width={bw + 8}
                        height={bh + 8}
                        fill="none"
                        stroke="#00D9FF"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                      />
                    )}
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
                      width={Math.min(240, Math.max(120, det.object_class.length * 10 + 70))}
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
            {uploadedMedia.preDisasterImage
              ? `Before / After Wipe: Uploaded Baseline (${uploadedMedia.preDisasterImage.fileName}) vs Post-Event`
              : 'Before / After Wipe (Simulated Pre-Event Reference vs Post-Event)'}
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

      {/* UAV Video Frame Playback Strip & Record Export */}
      {uploadedMedia.video && (
        <div className="pt-3 border-t border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#F8FAFC] block">
                UAV Sampled Frames ({uploadedMedia.video.frames.length}) · Extracted in{' '}
                <span className="font-mono text-[#00D9FF]">{uploadedMedia.video.processingDurationMs} ms</span>
              </span>
              <span className="text-[11px] text-[#FBBF24]">
                Sampled-frame analysis (not continuous real-time video tracking)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsVideoPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded bg-slate-800 border border-slate-600 text-xs text-[#F8FAFC]"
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
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(
                    JSON.stringify(
                      {
                        sourceVideo: uploadedMedia.video?.fileName,
                        analysisMode: 'sampled-frame',
                        processingDurationMs: uploadedMedia.video?.processingDurationMs,
                        frames: uploadedMedia.video?.frames.map((f) => ({
                          frameIndex: f.frameIndex,
                          timestampSec: f.timestampSec,
                          width: f.width,
                          height: f.height,
                        })),
                        detections,
                      },
                      null,
                      2
                    ),
                    `terrasentinel_uav_records_${scenario.id}.json`,
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded border border-slate-500 text-xs text-[#F8FAFC] hover:border-[#00D9FF]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export UAV JSON</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(
                    buildDetectionsCsv(detections),
                    `terrasentinel_uav_detections_${scenario.id}.csv`,
                    'text/csv'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded border border-slate-500 text-xs text-[#F8FAFC] hover:border-[#00D9FF]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export UAV CSV</span>
              </button>
            </div>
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
                    : 'border-slate-600 bg-[#070B14]'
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
  );
};
