import React from 'react';
import type { CombinedDetectionRecord } from '../types/domain';
import { SeverityLabel } from './SeverityBadge';

interface GeospatialDetectionTableProps {
  detections: CombinedDetectionRecord[];
  selectedDetectionId: string | null;
  onSelectDetectionRow: (det: CombinedDetectionRecord) => void;
}

export const GeospatialDetectionTable: React.FC<GeospatialDetectionTableProps> = ({
  detections,
  selectedDetectionId,
  onSelectDetectionRow,
}) => {
  return (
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
          {detections.map((det) => {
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
                    onClick={() => onSelectDetectionRow(det)}
                    className="min-h-[28px] px-1.5 py-0.5 rounded text-[#00D9FF] hover:underline font-medium text-left"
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
  );
};
