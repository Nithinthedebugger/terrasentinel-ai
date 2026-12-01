import React from 'react';
import { DetectionInspectorPanel } from '../components/DetectionInspectorPanel';
import { UploadDropzone } from '../components/UploadDropzone';
import { VisionImageryCanvas } from '../components/VisionImageryCanvas';
import type { UploadedMediaState } from '../hooks/useTerraSentinelState';
import type {
  CombinedDetectionRecord,
  OperationMode,
  ScenarioDataset,
  SensorModality,
} from '../types/domain';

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
  onUploadPreDisasterImage: (file: File) => Promise<void>;
  onClearPreDisasterImage: () => void;
  onClearOverrides: () => void;
  uploadStatusMsg: string | null;
  uploadErrorMsg: string | null;
  hasUploadedOverrides: boolean;
  isExtractingMedia?: boolean;
  onCancelMediaExtraction?: () => void;
  onRunPipeline: () => void;
}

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
  onUploadPreDisasterImage,
  onClearPreDisasterImage,
  onClearOverrides,
  uploadStatusMsg,
  uploadErrorMsg,
  hasUploadedOverrides,
  isExtractingMedia,
  onCancelMediaExtraction,
  onRunPipeline,
}) => {
  const activeVideoFrame =
    uploadedMedia.video && uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
      ? uploadedMedia.video.frames[uploadedMedia.activeVideoFrameIdx]
      : null;

  const selectedDetection =
    detections.find((d) => d.detection_id === selectedDetectionId) ?? detections[0] ?? null;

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
          className="px-4 py-2 min-h-[36px] rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF] transition-colors"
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
        isExtractingMedia={isExtractingMedia}
        onCancelMediaExtraction={onCancelMediaExtraction}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <VisionImageryCanvas
          scenario={scenario}
          detections={detections}
          uploadedMedia={uploadedMedia}
          onSelectVideoFrame={onSelectVideoFrame}
          onUploadPreDisasterImage={onUploadPreDisasterImage}
          onClearPreDisasterImage={onClearPreDisasterImage}
          selectedDetectionId={selectedDetectionId}
          onSelectDetection={onSelectDetection}
        />

        <DetectionInspectorPanel
          scenario={scenario}
          selectedDetection={selectedDetection}
          uploadedMedia={uploadedMedia}
        />
      </div>
    </div>
  );
};
