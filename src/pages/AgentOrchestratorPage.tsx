import React, { useState } from 'react';
import { Play, RotateCcw, Square } from 'lucide-react';
import { AgentStatusLabel } from '../components/SeverityBadge';
import type { AgentTraceEntry, StructuredPipelineOutput } from '../types/domain';

interface AgentOrchestratorPageProps {
  agentTrace: AgentTraceEntry[];
  pipelineOutput: StructuredPipelineOutput | null;
  isRunning: boolean;
  pipelineError: string | null;
  onRunPipeline: () => void;
  onCancelPipeline: () => void;
}

export const AgentOrchestratorPage: React.FC<AgentOrchestratorPageProps> = ({
  agentTrace,
  pipelineOutput,
  isRunning,
  pipelineError,
  onRunPipeline,
  onCancelPipeline,
}) => {
  const [showContractJson, setShowContractJson] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">
            Multimodal AI Agent Orchestrator
          </h1>
          <p className="text-xs text-[#CBD5E1] mt-0.5">
            Sequential dependency execution across five specialized TypeScript agents with validated handoffs and measured timings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelPipeline}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F87171] text-[#070B14] text-xs font-bold"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel Run</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRunPipeline}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00D9FF] text-[#070B14] text-xs font-bold hover:bg-[#38E2FF]"
            >
              {pipelineError ? (
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{pipelineError ? 'Retry Pipeline' : 'Execute Five-Agent Pipeline'}</span>
            </button>
          )}
        </div>
      </div>

      {pipelineError && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#F87171]/60 bg-[#F87171]/10 text-xs text-[#F87171]"
        >
          <strong>Upstream Execution Halted:</strong> {pipelineError}
        </div>
      )}

      {/* Five-Stage Execution Cards */}
      <ol className="space-y-4">
        {agentTrace.map((stage, idx) => (
          <li
            key={stage.agent_id}
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-[#070B14] border border-slate-700 flex items-center justify-center font-mono text-xs font-bold text-[#00D9FF]">
                  0{idx + 1}
                </span>
                <div>
                  <h2 className="text-base font-semibold text-[#F8FAFC]">{stage.agent_name}</h2>
                  <p className="text-xs text-[#CBD5E1]">
                    Provenance: {stage.data_provenance} · Measured Duration:{' '}
                    <span className="font-mono tabular-nums text-[#F8FAFC]">
                      {stage.duration_ms} ms
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <span className="text-xs font-mono tabular-nums text-[#CBD5E1]">
                  {stage.progress_percent}%
                </span>
                <AgentStatusLabel status={stage.status} />
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-[#070B14] overflow-hidden">
              <div
                className={`h-full transition-all ${
                  stage.status === 'failed'
                    ? 'bg-[#F87171]'
                    : stage.status === 'cancelled'
                    ? 'bg-[#FBBF24]'
                    : 'bg-[#00D9FF]'
                }`}
                style={{ width: `${stage.progress_percent}%` }}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <p className="text-slate-400 font-medium mb-1">Input Summary</p>
                <p className="text-[#CBD5E1]">{stage.input_summary}</p>
              </div>
              <div>
                <p className="text-slate-400 font-medium mb-1">Output Summary</p>
                <p className="text-[#F8FAFC]">{stage.output_summary}</p>
              </div>
              <div>
                <p className="text-slate-400 font-medium mb-1">Decision Rationale</p>
                <p className="text-[#CBD5E1]">{stage.decision_rationale}</p>
              </div>
            </div>

            {stage.evidence_references.length > 0 && (
              <div className="text-xs text-[#CBD5E1] pt-2 border-t border-slate-800/80">
                <span className="text-slate-400 mr-2">Evidence References:</span>
                <span className="font-mono">{stage.evidence_references.join(' · ')}</span>
              </div>
            )}

            {stage.error_message && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-[#F87171]/10 border border-[#F87171]/40 text-xs text-[#F87171]"
              >
                {stage.error_message}
              </div>
            )}
          </li>
        ))}
      </ol>

      {/* Structured AI Output Contract Inspector */}
      <section className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Validated Structured Output Contract (JSON)
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              Exposes execution_id, data_provenance, commander_briefing, agent_trace, detections, priority_zones, resource_deployment_plan, georeferencing_accuracy, telemetry_caveats, warnings, and RFC 7946 geojson.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showContractJson}
            onClick={() => setShowContractJson((v) => !v)}
            className="px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500 text-xs font-medium text-[#F8FAFC]"
          >
            {showContractJson ? 'Hide JSON Contract' : 'Inspect JSON Contract'}
          </button>
        </div>

        {showContractJson && pipelineOutput && (
          <pre className="p-4 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto max-h-96">
            {JSON.stringify(pipelineOutput, null, 2)}
          </pre>
        )}
      </section>
    </div>
  );
};
