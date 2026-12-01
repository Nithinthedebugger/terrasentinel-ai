import React, { useEffect, useRef, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import type { ResourceAllocationItem, ResourceDeploymentPlan } from '../types/domain';

interface ResourcePlannerPageProps {
  plan: ResourceDeploymentPlan | null;
  onSetApproval: (id: string, status: ResourceAllocationItem['approval_status']) => void;
}

export const ResourcePlannerPage: React.FC<ResourcePlannerPageProps> = ({
  plan,
  onSetApproval,
}) => {
  const [confirmTarget, setConfirmTarget] = useState<ResourceAllocationItem | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!confirmTarget) return;

    // Move initial keyboard focus into the modal
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setConfirmTarget(null);
        triggerBtnRef.current?.focus();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [confirmTarget]);

  const closeModal = () => {
    setConfirmTarget(null);
    setTimeout(() => triggerBtnRef.current?.focus(), 0);
  };

  if (!plan) {
    return (
      <div className="p-6 bg-[#101827] border border-slate-800 rounded-xl text-sm text-[#CBD5E1]">
        Run the intelligence pipeline to generate constraint-aware resource recommendations.
      </div>
    );
  }

  const inventoryRows = [
    {
      label: 'Rescue Teams',
      initial: plan.initial_inventory.rescueTeams,
      allocated: plan.allocated_totals.rescueTeams,
      remaining: plan.remaining_inventory.rescueTeams,
    },
    {
      label: 'Medical Teams',
      initial: plan.initial_inventory.medicalTeams,
      allocated: plan.allocated_totals.medicalTeams,
      remaining: plan.remaining_inventory.medicalTeams,
    },
    {
      label: 'Ambulances',
      initial: plan.initial_inventory.ambulances,
      allocated: plan.allocated_totals.ambulances,
      remaining: plan.remaining_inventory.ambulances,
    },
    {
      label: 'Rescue Boats',
      initial: plan.initial_inventory.rescueBoats,
      allocated: plan.allocated_totals.rescueBoats,
      remaining: plan.remaining_inventory.rescueBoats,
    },
    {
      label: 'Relief Supply Kits',
      initial: plan.initial_inventory.reliefSupplyKits,
      allocated: plan.allocated_totals.reliefSupplyKits,
      remaining: plan.remaining_inventory.reliefSupplyKits,
    },
    {
      label: 'Medical Supply Kits',
      initial: plan.initial_inventory.medicalSupplyKits,
      allocated: plan.allocated_totals.medicalSupplyKits,
      remaining: plan.remaining_inventory.medicalSupplyKits,
    },
    {
      label: 'Shelter Capacity',
      initial: plan.initial_inventory.emergencyShelterCapacity,
      allocated: plan.allocated_totals.emergencyShelterCapacity,
      remaining: plan.remaining_inventory.emergencyShelterCapacity,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">Emergency Resource Planner</h1>
        <p className="text-xs text-[#FBBF24] mt-1">{plan.advisory_disclaimer}</p>
      </div>

      {/* Inventory Conservation Grid */}
      <section
        aria-labelledby="inventory-balance-heading"
        className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="inventory-balance-heading" className="text-base font-semibold text-[#F8FAFC]">
            Inventory Conservation &amp; Remaining Capacity
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#00D9FF]">
            Primary Unit Utilisation: {plan.utilization_percent}%
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#070B14]/70">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#101827] text-[#CBD5E1]">
                <th scope="col" className="py-2.5 px-3">Resource Type</th>
                <th scope="col" className="py-2.5 px-3 text-right">Available</th>
                <th scope="col" className="py-2.5 px-3 text-right">Allocated</th>
                <th scope="col" className="py-2.5 px-3 text-right">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {inventoryRows.map((r) => (
                <tr key={r.label} className="border-b border-slate-800/70">
                  <td className="py-2 px-3 font-medium text-[#F8FAFC]">{r.label}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-[#CBD5E1]">{r.initial}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-[#00D9FF]">{r.allocated}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-[#4ADE80]">{r.remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Unmet Needs & Inaccessible Alerts */}
      {(plan.unmet_needs_summary.length > 0 || plan.inaccessible_zones.length > 0) && (
        <section
          aria-labelledby="unmet-needs-heading"
          className="bg-[#101827] border border-[#FBBF24]/40 rounded-xl p-5 space-y-2"
        >
          <h2 id="unmet-needs-heading" className="text-base font-semibold text-[#FBBF24]">
            Unmet Needs &amp; Accessibility Constraints
          </h2>
          <ul className="space-y-1 text-xs text-[#CBD5E1] list-disc pl-4">
            {plan.unmet_needs_summary.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Per-Zone Simulated Recommendations */}
      <section aria-labelledby="allocations-heading" className="space-y-4">
        <h2 id="allocations-heading" className="text-base font-semibold text-[#F8FAFC]">
          Zone-by-Zone Advisory Allocations (Human Approval Required)
        </h2>

        {plan.allocations.map((alloc) => (
          <article
            key={alloc.allocation_id}
            className="bg-[#101827] border border-slate-800 rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#CBD5E1]">
                  <span className="font-mono text-[#00D9FF]">{alloc.allocation_id}</span>
                  <span aria-hidden="true">·</span>
                  <span>Rank #{alloc.priority_rank}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      alloc.approval_status === 'Approved (Simulated)'
                        ? 'text-[#4ADE80] font-semibold'
                        : alloc.approval_status === 'Deferred'
                        ? 'text-[#F87171] font-semibold'
                        : 'text-[#FBBF24] font-semibold'
                    }
                  >
                    {alloc.approval_status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#F8FAFC] mt-0.5">{alloc.zone_name}</h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    triggerBtnRef.current = e.currentTarget;
                    setConfirmTarget(alloc);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-[#14B8A6] text-[#070B14] text-xs font-bold hover:bg-[#2DD4BF]"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Approve (Simulated)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetApproval(alloc.allocation_id, 'Deferred')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-800 border border-slate-600 text-[#F8FAFC] text-xs font-medium hover:bg-slate-700"
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Defer</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              {[
                { label: 'Rescue Teams', val: alloc.rescue_teams },
                { label: 'Medical Teams', val: alloc.medical_teams },
                { label: 'Ambulances', val: alloc.ambulances },
                { label: 'Rescue Boats', val: alloc.rescue_boats },
                { label: 'Relief Kits', val: alloc.relief_supply_kits },
                { label: 'Med Kits', val: alloc.medical_supply_kits },
                { label: 'Shelter Cap', val: alloc.shelter_capacity_allocated },
              ].map((cell) => (
                <div key={cell.label} className="p-2 rounded bg-[#070B14] border border-slate-800">
                  <p className="text-[11px] text-[#CBD5E1]">{cell.label}</p>
                  <p className="font-mono tabular-nums text-sm font-bold text-[#F8FAFC]">
                    {cell.val}
                  </p>
                </div>
              ))}
            </div>

            <div className="text-xs text-[#CBD5E1] space-y-1">
              <p>
                <strong className="text-[#F8FAFC]">Route Assessment:</strong> {alloc.route_summary}
              </p>
              <p>
                <strong className="text-[#F8FAFC]">Rationale:</strong> {alloc.rationale}
              </p>
            </div>
          </article>
        ))}
      </section>

      {/* Accessible Confirmation Modal with Focus Trap, Escape Handling, and Focus Restoration */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-dialog-title"
          aria-describedby="approval-dialog-desc"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            ref={modalRef}
            className="bg-[#101827] border border-slate-500 rounded-xl max-w-md w-full p-5 space-y-4"
          >
            <h2 id="approval-dialog-title" className="text-base font-bold text-[#F8FAFC]">
              Confirm Simulated Resource Approval
            </h2>
            <p id="approval-dialog-desc" className="text-xs text-[#CBD5E1] leading-relaxed">
              Approve advisory allocation <strong>{confirmTarget.allocation_id}</strong> for{' '}
              <strong>{confirmTarget.zone_name}</strong>? This prototype does not connect to real emergency dispatch services; field command verification is required before real-world action.
            </p>
            <div className="flex justify-end gap-2">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={closeModal}
                className="px-3.5 py-2 min-h-[36px] rounded-lg bg-slate-800 border border-slate-500 text-xs font-medium text-[#F8FAFC] hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetApproval(confirmTarget.allocation_id, 'Approved (Simulated)');
                  closeModal();
                }}
                className="px-4 py-2 min-h-[36px] rounded-lg bg-[#14B8A6] text-[#070B14] text-xs font-bold hover:bg-[#2DD4BF]"
              >
                Confirm Simulated Approval
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
