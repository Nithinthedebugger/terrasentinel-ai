import React from 'react';
import type { UploadedMediaState } from '../hooks/useTerraSentinelState';
import type { CombinedDetectionRecord, ScenarioDataset } from '../types/domain';
import { SeverityLabel } from './SeverityBadge';

interface DetectionInspectorPanelProps {
  scenario: ScenarioDataset;
  selectedDetection: CombinedDetectionRecord | null;
  uploadedMedia: UploadedMediaState;
}

export const DetectionInspectorPanel: React.FC<DetectionInspectorPanelProps> = ({
  scenario,
  selectedDetection,
  uploadedMedia,
}) => {
  const preTimestamp = uploadedMedia.preDisasterImage
    ? 'User-uploaded pre-disaster baseline'
    : scenario.preCaptureTimestamp ?? 'Pre-event reference';

  return (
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
              <dd className="capitalize text-[#F8FAFC] font-medium">
                {selectedDetection.object_class.replace('_', ' ')}
              </dd>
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

      {/* Explicit Multi-Temporal Before / After Structured Comparison */}
      <section
        aria-labelledby="temporal-comparison-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
      >
        <h2 id="temporal-comparison-heading" className="text-base font-semibold text-[#F8FAFC]">
          Multi-Temporal Before / After Comparison
        </h2>
        <dl className="space-y-2 text-xs">
          <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
            <dt className="text-[#CBD5E1] font-medium">
              Original Observation (<span className="font-mono text-[#00D9FF]">{preTimestamp}</span>)
            </dt>
            <dd className="text-[#F8FAFC] mt-1 leading-relaxed">
              {uploadedMedia.preDisasterImage
                ? `Uploaded baseline image "${uploadedMedia.preDisasterImage.fileName}" (${uploadedMedia.preDisasterImage.width}×${uploadedMedia.preDisasterImage.height} px) staged for visual wipe comparison.`
                : scenario.preDisasterNote}
            </dd>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800">
            <dt className="text-[#CBD5E1] font-medium">
              Updated Observation (
              <span className="font-mono text-[#00D9FF]">
                {selectedDetection?.timestamp ?? scenario.gnssPose.timestamp}
              </span>
              )
            </dt>
            <dd className="text-[#F8FAFC] mt-1 leading-relaxed">
              {selectedDetection ? selectedDetection.observable_changes : scenario.postDisasterNote}
            </dd>
          </div>
          <div className="flex justify-between border-b border-slate-800 pb-1.5 pt-1">
            <dt className="text-[#CBD5E1]">Damage Classification</dt>
            <dd>
              <SeverityLabel level={selectedDetection?.damage_severity ?? 'Unknown'} />
            </dd>
          </div>
          <div className="pt-1">
            <dt className="text-[#CBD5E1] mb-0.5">Change Evidence &amp; Uncertainty</dt>
            <dd className="text-[#CBD5E1] leading-relaxed">
              {selectedDetection
                ? `${selectedDetection.visual_evidence} Uncertainty: ${selectedDetection.uncertainty_notes}`
                : 'Select a detection to inspect asset-level pre/post change evidence; where contrast is insufficient, damage remains Unknown without fabricated destruction percentages.'}
            </dd>
          </div>
        </dl>
      </section>

      <div className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#F8FAFC]">Sensor Feed Metadata &amp; Provenance</h2>
        <ul className="space-y-2.5 text-xs">
          {scenario.sensorMetadata.map((meta) => {
            const supportLabel =
              meta.modality === 'Optical' || meta.modality === 'UAV'
                ? 'Browser Image/Frame Capable'
                : 'Metadata-Only / Simulated Canvas';
            return (
              <li key={meta.modality} className="border-b border-slate-800 pb-2 last:border-b-0">
                <div className="flex justify-between font-medium text-[#F8FAFC]">
                  <span>{meta.modality} · {meta.platform}</span>
                  <span className="font-mono tabular-nums text-[#00D9FF]">
                    {meta.resolutionMeters !== null ? `${meta.resolutionMeters}m GSD` : 'N/A'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#14B8A6] mt-0.5">{supportLabel}</p>
                <p className="text-[#CBD5E1] mt-0.5">{meta.spectralBands} · {meta.notes}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
};
