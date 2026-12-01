import React from 'react';
import type { OperationMode, ScenarioDataset } from '../types/domain';

interface SystemSettingsPageProps {
  mode: OperationMode;
  onChangeMode: (m: OperationMode) => void;
  serverGeminiConfigured: boolean | null;
  videoIntervalSec: number;
  onChangeVideoInterval: (v: number) => void;
  maxVideoFrames: number;
  onChangeMaxVideoFrames: (v: number) => void;
  maxImageDimension: number;
  onChangeMaxImageDimension: (v: number) => void;
  enableOnlineTiles: boolean;
  onToggleOnlineTiles: (v: boolean) => void;
  scenario: ScenarioDataset;
}

export const SystemSettingsPage: React.FC<SystemSettingsPageProps> = ({
  mode,
  onChangeMode,
  serverGeminiConfigured,
  videoIntervalSec,
  onChangeVideoInterval,
  maxVideoFrames,
  onChangeMaxVideoFrames,
  maxImageDimension,
  onChangeMaxImageDimension,
  enableOnlineTiles,
  onToggleOnlineTiles,
  scenario,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          System Settings &amp; Edge Architecture
        </h1>
        <p className="text-xs text-[#CBD5E1] mt-0.5">
          Configure operation mode, bounded media sampling for low-spec hardware, offline map tiles, and review edge deployment specifications.
        </p>
      </div>

      {/* Mode & Mapping Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-labelledby="settings-mode-heading"
          className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 id="settings-mode-heading" className="text-base font-semibold text-[#F8FAFC]">
            Analysis Mode &amp; Map Connectivity
          </h2>

          <div className="space-y-2 text-xs">
            <p className="text-[#CBD5E1]">
              Server Gemini Integration:{' '}
              <strong className="text-[#F8FAFC]">
                {serverGeminiConfigured === true
                  ? 'Configured via server-side environment'
                  : 'Not configured (Demonstration Mode operates 100% offline)'}
              </strong>
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                aria-pressed={mode === 'demonstration'}
                onClick={() => onChangeMode('demonstration')}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold ${
                  mode === 'demonstration'
                    ? 'bg-[#14B8A6]/20 border-[#14B8A6] text-[#F8FAFC]'
                    : 'bg-[#070B14] border-slate-700 text-[#CBD5E1]'
                }`}
              >
                Demonstration Mode (Offline Deterministic)
              </button>
              <button
                type="button"
                aria-pressed={mode === 'live'}
                onClick={() => onChangeMode('live')}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold ${
                  mode === 'live'
                    ? 'bg-[#00D9FF]/20 border-[#00D9FF] text-[#F8FAFC]'
                    : 'bg-[#070B14] border-slate-700 text-[#CBD5E1]'
                }`}
              >
                Live Analysis Mode (Server Gemini)
              </button>
            </div>
          </div>

          <div className="flex items-start gap-3 pt-2 border-t border-slate-800">
            <input
              id="online-tiles-toggle"
              type="checkbox"
              checked={enableOnlineTiles}
              onChange={(e) => onToggleOnlineTiles(e.target.checked)}
              className="mt-0.5 h-5 w-5 min-w-[20px] accent-[#00D9FF] border border-slate-500 rounded cursor-pointer"
            />
            <label htmlFor="online-tiles-toggle" className="text-xs text-[#CBD5E1] cursor-pointer leading-relaxed">
              Enable optional OpenStreetMap basemap tiles (requires internet access; when unchecked, Leaflet uses the bundled offline vector grid).
            </label>
          </div>
        </section>

        {/* Efficiency & Frame Sampling */}
        <section
          aria-labelledby="settings-efficiency-heading"
          className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 id="settings-efficiency-heading" className="text-base font-semibold text-[#F8FAFC]">
            Bounded Media Sampling &amp; Efficiency
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="cfg-video-interval" className="text-[#CBD5E1]">
                  UAV Video Sample Interval (sec)
                </label>
                <span className="font-mono tabular-nums text-[#00D9FF]">{videoIntervalSec} s</span>
              </div>
              <input
                id="cfg-video-interval"
                type="range"
                min={0.5}
                max={5}
                step={0.5}
                value={videoIntervalSec}
                onChange={(e) => onChangeVideoInterval(Number(e.target.value))}
                className="w-full accent-[#00D9FF]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="cfg-max-frames" className="text-[#CBD5E1]">
                  Max Extracted UAV Frames
                </label>
                <span className="font-mono tabular-nums text-[#00D9FF]">{maxVideoFrames}</span>
              </div>
              <input
                id="cfg-max-frames"
                type="range"
                min={1}
                max={12}
                step={1}
                value={maxVideoFrames}
                onChange={(e) => onChangeMaxVideoFrames(Number(e.target.value))}
                className="w-full accent-[#00D9FF]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="cfg-max-dim" className="text-[#CBD5E1]">
                  Max Resized Image Dimension (px)
                </label>
                <span className="font-mono tabular-nums text-[#00D9FF]">{maxImageDimension} px</span>
              </div>
              <select
                id="cfg-max-dim"
                value={maxImageDimension}
                onChange={(e) => onChangeMaxImageDimension(Number(e.target.value))}
                className="w-full bg-[#070B14] border border-slate-500 rounded-lg px-2.5 py-1.5 min-h-[34px] text-[#F8FAFC]"
              >
                <option value={640}>640 px (Ultra-Low Bandwidth)</option>
                <option value={960}>960 px (Balanced)</option>
                <option value={1280}>1280 px (Standard 720p)</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* Active Camera & GNSS Intrinsics Summary */}
      <section
        aria-labelledby="settings-camera-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
      >
        <h2 id="settings-camera-heading" className="text-base font-semibold text-[#F8FAFC]">
          Active Scenario Camera Intrinsics &amp; GNSS Telemetry ({scenario.code})
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
          {[
            { label: 'Focal Length', val: `${scenario.cameraIntrinsics.focalLengthMm} mm` },
            {
              label: 'Sensor Size',
              val: `${scenario.cameraIntrinsics.sensorWidthMm}×${scenario.cameraIntrinsics.sensorHeightMm} mm`,
            },
            { label: 'Altitude AGL', val: `${scenario.gnssPose.altitudeAglMeters} m` },
            { label: 'Yaw', val: `${scenario.gnssPose.yawDeg}°` },
            { label: 'Pitch', val: `${scenario.gnssPose.pitchDeg}°` },
            { label: 'Roll', val: `${scenario.gnssPose.rollDeg}°` },
          ].map((item) => (
            <div key={item.label} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
              <p className="text-[#CBD5E1]">{item.label}</p>
              <p className="font-mono tabular-nums text-sm font-semibold text-[#F8FAFC] mt-0.5">
                {item.val}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Edge Deployment Architecture Note */}
      <section
        aria-labelledby="edge-arch-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3 text-xs text-[#CBD5E1]"
      >
        <h2 id="edge-arch-heading" className="text-base font-semibold text-[#F8FAFC]">
          Implemented Pipeline vs. Future Edge Deployment Architecture
        </h2>
        <p>
          <strong className="text-[#4ADE80]">Implemented Today:</strong> Deterministic TypeScript pinhole georeferencing with memoized projections, Dijkstra road routing, client-side HTML5 canvas frame sampling and image resizing, bounded record validation, and optional server-side Gemini multimodal inference.
        </p>
        <p>
          <strong className="text-[#00D9FF]">Future Edge Deployment Roadmap (Not Active in Browser Prototype):</strong> Deploying compact vision detectors (e.g., YOLOv8-nano / RT-DETR-tiny) exported to <strong>ONNX</strong> onto <strong>NVIDIA Jetson</strong> Orin Nano/NX UAV companion computers using <strong>TensorRT</strong> execution engines with <strong>FP16 inference</strong> and calibrated <strong>INT8 quantisation</strong>. Combined with adaptive 1–2 Hz <strong>frame sampling</strong>, this enables fully <strong>offline inference</strong> onboard tactical drones during communications blackouts, streaming only lightweight validated JSON/GeoJSON telemetry packets to the Command Centre.
        </p>
      </section>
    </div>
  );
};
