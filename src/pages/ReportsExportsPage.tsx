import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  buildAgentExecutionReport,
  buildCommanderBriefingReport,
  buildDetectionsCsv,
  buildDigitalTwinComparisonReport,
  buildGeoreferencingReport,
  buildResourceAllocationReport,
  triggerBrowserDownload,
} from '../exporters/exportGenerators';
import type {
  DigitalTwinComparison,
  DigitalTwinParams,
  ScenarioDataset,
  StructuredPipelineOutput,
} from '../types/domain';

interface ReportsExportsPageProps {
  scenario: ScenarioDataset;
  pipelineOutput: StructuredPipelineOutput | null;
  digitalTwinParams: DigitalTwinParams;
  digitalTwinComparison: DigitalTwinComparison | null;
}

export const ReportsExportsPage: React.FC<ReportsExportsPageProps> = ({
  scenario,
  pipelineOutput,
  digitalTwinParams,
  digitalTwinComparison,
}) => {
  const [previewTab, setPreviewTab] = useState<'geojson' | 'csv' | 'briefing'>('geojson');

  const geojsonStr = useMemo(
    () => (pipelineOutput ? JSON.stringify(pipelineOutput.geojson, null, 2) : ''),
    [pipelineOutput]
  );
  const csvStr = useMemo(
    () => (pipelineOutput ? buildDetectionsCsv(pipelineOutput.detections) : ''),
    [pipelineOutput]
  );
  const briefingStr = useMemo(
    () => (pipelineOutput ? buildCommanderBriefingReport(pipelineOutput) : ''),
    [pipelineOutput]
  );

  if (!pipelineOutput) {
    return (
      <div className="p-6 bg-[#101827] border border-slate-800 rounded-xl text-sm text-[#CBD5E1]">
        Run the intelligence pipeline before exporting reports.
      </div>
    );
  }

  const exportsList = [
    {
      title: 'Detections GeoJSON (RFC 7946)',
      desc: 'FeatureCollection with longitude-first coordinates and null geometry for missing telemetry.',
      filename: `terrasentinel_${scenario.id}_detections.geojson`,
      mime: 'application/geo+json',
      content: geojsonStr,
    },
    {
      title: 'Detections CSV (Formula-Safe)',
      desc: 'All 16 mandatory detection fields with RFC 4180 quoting and spreadsheet formula neutralization.',
      filename: `terrasentinel_${scenario.id}_detections.csv`,
      mime: 'text/csv',
      content: csvStr,
    },
    {
      title: 'Commander Briefing (Markdown)',
      desc: 'Concise evidence-grounded findings, telemetry caveats, and operational warnings.',
      filename: `terrasentinel_${scenario.id}_briefing.md`,
      mime: 'text/markdown',
      content: briefingStr,
    },
    {
      title: 'Agent Execution Trace Report',
      desc: 'Sequential five-agent input/output summaries, durations, rationales, and provenance.',
      filename: `terrasentinel_${scenario.id}_agent_trace.json`,
      mime: 'application/json',
      content: buildAgentExecutionReport(pipelineOutput),
    },
    {
      title: 'Georeferencing Accuracy Report',
      desc: 'Checkpoint-by-checkpoint estimated vs ground-truth coordinates, MPE, RMSE, and pass/fail status.',
      filename: `terrasentinel_${scenario.id}_georeferencing.json`,
      mime: 'application/json',
      content: buildGeoreferencingReport(pipelineOutput),
    },
    {
      title: 'Resource Allocation Report',
      desc: 'Initial inventory, zone allocations, unmet needs, and human-approval status.',
      filename: `terrasentinel_${scenario.id}_resources.json`,
      mime: 'application/json',
      content: buildResourceAllocationReport(pipelineOutput),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">Reports &amp; Exports</h1>
        <p className="text-xs text-[#CBD5E1] mt-0.5">
          One-click RFC 7946 GeoJSON, formula-injection-protected CSV, and audit-ready intelligence reports.
        </p>
      </div>

      <section
        aria-label="Downloadable intelligence reports"
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {exportsList.map((exp) => (
          <div
            key={exp.title}
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <h2 className="text-sm font-bold text-[#F8FAFC]">{exp.title}</h2>
              <p className="text-xs text-[#CBD5E1] mt-1">{exp.desc}</p>
            </div>
            <button
              type="button"
              onClick={() => triggerBrowserDownload(exp.content, exp.filename, exp.mime)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download</span>
            </button>
          </div>
        ))}

        {digitalTwinComparison && (
          <div className="bg-[#101827] border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#F8FAFC]">
                Digital Twin Comparison Report
              </h2>
              <p className="text-xs text-[#CBD5E1] mt-1">
                Side-by-side baseline vs modified What-If simulation parameters and outcomes.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                triggerBrowserDownload(
                  buildDigitalTwinComparisonReport(
                    scenario.name,
                    digitalTwinParams,
                    digitalTwinComparison
                  ),
                  `terrasentinel_${scenario.id}_digital_twin.json`,
                  'application/json'
                )
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#14B8A6] text-[#070B14] text-xs font-bold hover:bg-[#2DD4BF]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Twin Report</span>
            </button>
          </div>
        )}
      </section>

      {/* Export Preview */}
      <section className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Export Payload Preview</h2>
          <div className="flex gap-1.5" role="tablist" aria-label="Export preview format">
            {[
              { id: 'geojson', label: 'RFC 7946 GeoJSON' },
              { id: 'csv', label: 'CSV Table' },
              { id: 'briefing', label: 'Commander Briefing' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={previewTab === tab.id}
                onClick={() => setPreviewTab(tab.id as typeof previewTab)}
                className={`px-3 py-1.5 rounded text-xs font-medium border ${
                  previewTab === tab.id
                    ? 'bg-[#00D9FF]/15 border-[#00D9FF]/60 text-[#F8FAFC]'
                    : 'bg-[#070B14] border-slate-800 text-[#CBD5E1]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <pre className="p-4 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-80">
          {previewTab === 'geojson'
            ? geojsonStr
            : previewTab === 'csv'
            ? csvStr
            : briefingStr}
        </pre>
      </section>
    </div>
  );
};
