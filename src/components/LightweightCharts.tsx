import React from 'react';
import type { CombinedDetectionRecord, DigitalTwinComparison } from '../types/domain';

export const SeverityDistributionChart: React.FC<{
  detections: CombinedDetectionRecord[];
}> = ({ detections }) => {
  const categories: Array<{
    key: CombinedDetectionRecord['damage_severity'];
    color: string;
  }> = [
    { key: 'Destroyed', color: '#F87171' },
    { key: 'Major', color: '#FBBF24' },
    { key: 'Minor', color: '#00D9FF' },
    { key: 'Intact', color: '#4ADE80' },
    { key: 'Unknown', color: '#94A3B8' },
  ];

  const counts = categories.map((c) => ({
    ...c,
    count: detections.filter((d) => d.damage_severity === c.key).length,
  }));
  const maxCount = Math.max(1, ...counts.map((c) => c.count));
  const summaryText = counts.map((c) => `${c.key}: ${c.count}`).join(', ');

  return (
    <figure className="space-y-3">
      <svg
        viewBox="0 0 360 130"
        className="w-full h-36"
        role="img"
        aria-label={`Disaster severity distribution chart: ${summaryText}`}
      >
        {counts.map((item, idx) => {
          const y = 10 + idx * 24;
          const barWidth = Math.round((item.count / maxCount) * 200);
          return (
            <g key={item.key}>
              <text
                x="4"
                y={y + 13}
                fill="#CBD5E1"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {item.key}
              </text>
              <rect
                x="92"
                y={y + 2}
                width="200"
                height="14"
                rx="3"
                fill="#070B14"
                stroke="#1E293B"
                strokeWidth="1"
              />
              {item.count > 0 && (
                <rect
                  x="92"
                  y={y + 2}
                  width={Math.max(4, barWidth)}
                  height="14"
                  rx="3"
                  fill={item.color}
                />
              )}
              <text
                x="306"
                y={y + 13}
                fill="#F8FAFC"
                fontSize="11"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {item.count}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-[#CBD5E1]">
        Chart summary across {detections.length} detections: {summaryText}.
      </figcaption>
    </figure>
  );
};

export const DigitalTwinComparisonChart: React.FC<{
  comparison: DigitalTwinComparison;
}> = ({ comparison }) => {
  const metrics = [
    {
      label: 'Avg Priority Score',
      base: comparison.baseline.totalPriorityScoreAvg,
      sim: comparison.simulated.totalPriorityScoreAvg,
      max: 100,
      unit: '',
    },
    {
      label: 'Coverage (%)',
      base: comparison.baseline.coveragePercent,
      sim: comparison.simulated.coveragePercent,
      max: 100,
      unit: '%',
    },
    {
      label: 'Allocated Units',
      base: comparison.baseline.allocatedResourcesTotal,
      sim: comparison.simulated.allocatedResourcesTotal,
      max: Math.max(
        10,
        comparison.baseline.allocatedResourcesTotal,
        comparison.simulated.allocatedResourcesTotal
      ),
      unit: '',
    },
    {
      label: 'Unmet Needs',
      base: comparison.baseline.unmetNeedsCount,
      sim: comparison.simulated.unmetNeedsCount,
      max: Math.max(
        6,
        comparison.baseline.unmetNeedsCount,
        comparison.simulated.unmetNeedsCount
      ),
      unit: '',
    },
  ];

  const summary = metrics
    .map((m) => `${m.label}: Baseline ${m.base}${m.unit} vs Simulated ${m.sim}${m.unit}`)
    .join('; ');

  return (
    <figure className="space-y-3">
      <svg
        viewBox="0 0 520 175"
        className="w-full h-44"
        role="img"
        aria-label={`Digital Twin baseline vs simulated comparison chart: ${summary}`}
      >
        <g transform="translate(150, 10)">
          <rect x="0" y="0" width="12" height="10" fill="#64748B" rx="2" />
          <text x="18" y="9" fill="#CBD5E1" fontSize="11">
            Baseline Scenario
          </text>
          <rect x="145" y="0" width="12" height="10" fill="#00D9FF" rx="2" />
          <text x="163" y="9" fill="#F8FAFC" fontSize="11">
            Simulated What-If
          </text>
        </g>

        {metrics.map((m, idx) => {
          const y = 34 + idx * 34;
          const baseW = Math.round((m.base / m.max) * 240);
          const simW = Math.round((m.sim / m.max) * 240);
          return (
            <g key={m.label}>
              <text x="4" y={y + 14} fill="#CBD5E1" fontSize="11">
                {m.label}
              </text>
              <rect
                x="150"
                y={y}
                width={Math.max(3, baseW)}
                height="9"
                rx="2"
                fill="#64748B"
              />
              <text
                x={156 + Math.max(3, baseW)}
                y={y + 8}
                fill="#CBD5E1"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {m.base}
                {m.unit}
              </text>
              <rect
                x="150"
                y={y + 12}
                width={Math.max(3, simW)}
                height="9"
                rx="2"
                fill="#00D9FF"
              />
              <text
                x={156 + Math.max(3, simW)}
                y={y + 20}
                fill="#F8FAFC"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {m.sim}
                {m.unit}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-[#CBD5E1]">{summary}.</figcaption>
    </figure>
  );
};
