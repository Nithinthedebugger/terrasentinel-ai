import React, { useRef, useState } from 'react';
import { Download, FileUp, RotateCcw, Square } from 'lucide-react';
import { triggerBrowserDownload } from '../exporters/exportGenerators';
import { EXAMPLE_TEMPLATES } from '../services/ingestionService';
import type { OperationMode, SensorModality } from '../types/domain';

interface UploadDropzoneProps {
  mode: OperationMode;
  selectedModality: SensorModality;
  onSelectModality: (m: SensorModality) => void;
  userConsentedToExternalAi: boolean;
  onToggleConsent: (checked: boolean) => void;
  onFileUpload: (file: File) => Promise<void>;
  onClearOverrides: () => void;
  uploadStatusMsg: string | null;
  uploadErrorMsg: string | null;
  hasUploadedOverrides: boolean;
  isExtractingMedia?: boolean;
  onCancelMediaExtraction?: () => void;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  mode,
  selectedModality,
  onSelectModality,
  userConsentedToExternalAi,
  onToggleConsent,
  onFileUpload,
  onClearOverrides,
  uploadStatusMsg,
  uploadErrorMsg,
  hasUploadedOverrides,
  isExtractingMedia = false,
  onCancelMediaExtraction,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onFileUpload(files[0]);
  };

  return (
    <section
      aria-labelledby="ingestion-heading"
      className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="ingestion-heading" className="text-base font-semibold text-[#F8FAFC]">
            Multimodal &amp; Telemetry Ingestion
          </h2>
          <p className="text-xs text-[#CBD5E1] mt-0.5">
            Upload JPEG, PNG, WebP imagery, MP4/WebM UAV video, JSON telemetry, CSV detections, or RFC 7946 GeoJSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="upload-modality-select" className="text-xs text-[#CBD5E1]">
            Feed Modality
          </label>
          <select
            id="upload-modality-select"
            value={selectedModality}
            onChange={(e) => onSelectModality(e.target.value as SensorModality)}
            className="bg-[#070B14] border border-slate-500 rounded-lg px-2.5 py-1.5 min-h-[36px] text-xs text-[#F8FAFC]"
          >
            <option value="Optical">Optical</option>
            <option value="UAV">UAV</option>
            <option value="SAR">SAR (Metadata/Demo Simulation)</option>
            <option value="Hyperspectral">Hyperspectral (Metadata/Demo Simulation)</option>
          </select>

          {hasUploadedOverrides && (
            <button
              type="button"
              onClick={onClearOverrides}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium bg-slate-800 border border-slate-600 hover:bg-slate-700 text-[#F8FAFC] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset to Scenario</span>
            </button>
          )}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={`border border-dashed rounded-lg p-5 text-center transition-colors ${
          isDragging
            ? 'border-[#00D9FF] bg-[#00D9FF]/10'
            : uploadErrorMsg
            ? 'border-[#F87171] bg-[#070B14]/60'
            : 'border-slate-500 bg-[#070B14]/60'
        }`}
      >
        <input
          ref={inputRef}
          id="multimodal-file-input"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.json,.csv,.geojson"
          aria-invalid={Boolean(uploadErrorMsg)}
          aria-describedby={uploadErrorMsg ? 'upload-error-message' : undefined}
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
          aria-label="Upload disaster imagery, UAV video, JSON telemetry, CSV detections, or GeoJSON"
        />
        <FileUp className="w-6 h-6 text-[#00D9FF] mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm text-[#F8FAFC] font-medium">
          Drag and drop sensor files here, or browse from disk
        </p>
        <p className="text-xs text-[#CBD5E1] mt-1">
          Limits: Images ≤ 10 MB · Videos ≤ 50 MB · Telemetry/GeoJSON ≤ 2 MB (max 500 records)
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={isExtractingMedia}
            onClick={() => inputRef.current?.click()}
            className="px-4 py-2 min-h-[36px] rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF] disabled:opacity-60 transition-colors"
          >
            {isExtractingMedia ? 'Validating & Sampling Media...' : 'Select File to Validate'}
          </button>
          {isExtractingMedia && onCancelMediaExtraction && (
            <button
              type="button"
              onClick={onCancelMediaExtraction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg bg-[#F87171] text-[#070B14] text-xs font-bold hover:bg-[#FCA5A5]"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel Extraction</span>
            </button>
          )}
        </div>
      </div>

      {mode === 'live' && (
        <div className="flex items-start gap-3 p-3 rounded-lg bg-[#070B14] border border-slate-600">
          <input
            id="external-ai-consent-checkbox"
            type="checkbox"
            checked={userConsentedToExternalAi}
            onChange={(e) => onToggleConsent(e.target.checked)}
            className="mt-0.5 h-5 w-5 min-w-[20px] accent-[#00D9FF] border border-slate-500 rounded cursor-pointer"
          />
          <label htmlFor="external-ai-consent-checkbox" className="text-xs text-[#CBD5E1] cursor-pointer leading-relaxed">
            I explicitly confirm transmitting uploaded imagery to the server-side Gemini multimodal endpoint when running Live Analysis Mode.
          </label>
        </div>
      )}

      {uploadStatusMsg && (
        <div
          id="upload-status-message"
          role="status"
          className="p-3 rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 text-xs text-[#F8FAFC]"
        >
          {uploadStatusMsg}
        </div>
      )}

      {uploadErrorMsg && (
        <div
          id="upload-error-message"
          role="alert"
          className="p-3 rounded-lg border border-[#F87171]/60 bg-[#F87171]/10 text-xs text-[#F87171]"
        >
          {uploadErrorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
        <span className="text-xs text-[#CBD5E1] mr-1">Download Example Templates:</span>
        <button
          type="button"
          onClick={() =>
            triggerBrowserDownload(
              EXAMPLE_TEMPLATES.telemetryJson,
              'terrasentinel_telemetry_template.json',
              'application/json'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded border border-slate-500 hover:border-[#00D9FF] text-xs text-[#CBD5E1] hover:text-[#F8FAFC]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>JSON Telemetry</span>
        </button>
        <button
          type="button"
          onClick={() =>
            triggerBrowserDownload(
              EXAMPLE_TEMPLATES.detectionsCsv,
              'terrasentinel_detections_template.csv',
              'text/csv'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded border border-slate-500 hover:border-[#00D9FF] text-xs text-[#CBD5E1] hover:text-[#F8FAFC]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>CSV Detections</span>
        </button>
        <button
          type="button"
          onClick={() =>
            triggerBrowserDownload(
              EXAMPLE_TEMPLATES.sampleGeoJson,
              'terrasentinel_sample.geojson',
              'application/geo+json'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded border border-slate-500 hover:border-[#00D9FF] text-xs text-[#CBD5E1] hover:text-[#F8FAFC]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>GeoJSON Points</span>
        </button>
      </div>
    </section>
  );
};
