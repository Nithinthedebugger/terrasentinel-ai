import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  XCircle,
} from 'lucide-react';
import type { AgentStatus, DamageSeverity, PriorityClassification } from '../types/domain';

export const SeverityLabel: React.FC<{
  level: DamageSeverity | PriorityClassification;
}> = ({ level }) => {
  switch (level) {
    case 'Critical':
    case 'Destroyed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F87171]">
          <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{level}</span>
        </span>
      );
    case 'High':
    case 'Major':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{level}</span>
        </span>
      );
    case 'Medium':
    case 'Minor':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00D9FF]">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{level}</span>
        </span>
      );
    case 'Low':
    case 'Intact':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4ADE80]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{level}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1]">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{level}</span>
        </span>
      );
  }
};

export const AgentStatusLabel: React.FC<{ status: AgentStatus }> = ({ status }) => {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4ADE80]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Completed</span>
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00D9FF]">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Running</span>
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F87171]">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Failed</span>
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Cancelled</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1]">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Pending</span>
        </span>
      );
  }
};
