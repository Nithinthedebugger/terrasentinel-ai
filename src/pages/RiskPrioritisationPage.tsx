import React from 'react';
import { DEFAULT_PRIORITY_WEIGHTS, type PriorityWeights } from '../agents/agent4Prioritisation';
import { SeverityLabel } from '../components/SeverityBadge';
import type { PriorityZone } from '../types/domain';

interface RiskPrioritisationPageProps {
  priorityZones: PriorityZone[];
  weights: PriorityWeights;
  onChangeWeights: (w: PriorityWeights) => void;
}

export const RiskPrioritisationPage: React.FC<RiskPrioritisationPageProps> = ({
  priorityZones,
  weights,
  onChangeWeights,
}) => {
  const handleWeightAdjust = (key: keyof PriorityWeights, rawVal: number) => {
    const updated = { ...weights, [key]: rawVal };
    const total = Object.values(updated).reduce((a, b) => a + b, 0) || 1;
    const normalized: PriorityWeights = {
      damageSeverity: Number((updated.damageSeverity / total).toFixed(3)),
      urgencyOfNeeds: Number((updated.urgencyOfNeeds / total).toFixed(3)),
      populationVulnerability: Number((updated.populationVulnerability / total).toFixed(3)),
      criticalInfrastructureImpact: Number((updated.criticalInfrastructureImpact / total).toFixed(3)),
      accessibilityConstraint: Number((updated.accessibilityConstraint / total).toFixed(3)),
    };
    onChangeWeights(normalized);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">
            Explainable Rescue Priority Index
          </h1>
          <p className="text-xs text-[#CBD5E1] mt-0.5">
            Transparent weighted priority scoring (0–100) keeping observed urgency separate from operational route feasibility.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChangeWeights(DEFAULT_PRIORITY_WEIGHTS)}
          className="px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500 text-xs font-medium text-[#F8FAFC]"
        >
          Reset Default Weights
        </button>
      </div>

      {/* Configurable Weight Panel */}
      <section
        aria-labelledby="weights-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <h2 id="weights-heading" className="text-base font-semibold text-[#F8FAFC]">
          Configurable Priority Factor Weights (Auto-Normalized)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          {[
            { key: 'damageSeverity' as const, label: 'Damage Severity' },
            { key: 'urgencyOfNeeds' as const, label: 'Urgency of Needs' },
            { key: 'populationVulnerability' as const, label: 'Vulnerability' },
            { key: 'criticalInfrastructureImpact' as const, label: 'Critical Infra' },
            { key: 'accessibilityConstraint' as const, label: 'Access Constraint' },
          ].map((item) => (
            <div key={item.key} className="space-y-1.5">
              <div className="flex justify-between text-[#CBD5E1]">
                <label htmlFor={`weight-${item.key}`}>{item.label}</label>
                <span className="font-mono tabular-nums text-[#00D9FF]">
                  {Math.round(weights[item.key] * 100)}%
                </span>
              </div>
              <input
                id={`weight-${item.key}`}
                type="range"
                min={0.05}
                max={0.6}
                step={0.05}
                value={weights[item.key]}
                onChange={(e) => handleWeightAdjust(item.key, Number(e.target.value))}
                className="w-full accent-[#00D9FF]"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Ranked Priority Zones */}
      <div className="space-y-4">
        {priorityZones.map((zone) => (
          <article
            key={zone.zone_id}
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#CBD5E1]">
                  <span className="font-mono font-bold text-[#00D9FF]">
                    Rank #{zone.priority_rank}
                  </span>
                  <span aria-hidden="true">·</span>
                  <SeverityLabel level={zone.classification} />
                  <span aria-hidden="true">·</span>
                  <span>
                    Feasibility:{' '}
                    <strong className="text-[#F8FAFC]">{zone.operational_feasibility}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Human Review:{' '}
                    <strong className="text-[#FBBF24]">
                      {zone.requires_human_review ? 'Required' : 'Optional'}
                    </strong>
                  </span>
                </div>
                <h2 className="text-lg font-bold text-[#F8FAFC] mt-1">{zone.zone_name}</h2>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right">
                  <p className="text-[11px] text-[#CBD5E1]">Priority Index</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#F8FAFC]">
                    {zone.priority_score}
                    <span className="text-xs text-[#CBD5E1]">/100</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#CBD5E1]">Urgency (Decoupled)</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#14B8A6]">
                    {zone.urgency_score}
                    <span className="text-xs text-[#CBD5E1]">/100</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Factor Contribution Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
              {[
                { label: 'Damage', val: zone.factor_contributions.damage_severity },
                { label: 'Urgency', val: zone.factor_contributions.urgency_of_needs },
                { label: 'Vulnerability', val: zone.factor_contributions.population_vulnerability },
                { label: 'Critical Infra', val: zone.factor_contributions.critical_infrastructure_impact },
                { label: 'Access Constraint', val: zone.factor_contributions.accessibility_constraint },
              ].map((f) => (
                <div key={f.label} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#CBD5E1]">{f.label}</span>
                    <span className="font-mono tabular-nums text-[#F8FAFC]">{f.val}</span>
                  </div>
                  <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#00D9FF]"
                      style={{ width: `${Math.min(100, f.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-400 font-medium mb-1">Evidence Summary &amp; Sources</p>
                <p className="text-[#CBD5E1]">{zone.evidence_summary}</p>
                {zone.evidence_sources.length > 0 && (
                  <p className="font-mono text-[11px] text-[#00D9FF] mt-1">
                    Sources: {zone.evidence_sources.join(', ')}
                  </p>
                )}
              </div>
              <div>
                <p className="text-slate-400 font-medium mb-1">Uncertainty &amp; Missing Information</p>
                <p className="text-[#CBD5E1]">{zone.uncertainty_notes}</p>
                {zone.missing_information.length > 0 && (
                  <p className="text-[#FBBF24] mt-1">{zone.missing_information.join(' ')}</p>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
