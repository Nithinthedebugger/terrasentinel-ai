import type {
  AgentTraceEntry,
  DataProvenance,
  PriorityZone,
  ResourceAllocationItem,
  ResourceDeploymentPlan,
  ResourceInventory,
  ScenarioDataset,
  SpatialAssessment,
} from '../types/domain';

export interface Agent5Input {
  priorityZones: PriorityZone[];
  spatialAssessments: SpatialAssessment[];
  scenario: ScenarioDataset;
  inventoryOverride?: ResourceInventory;
  provenance: DataProvenance;
  signal?: AbortSignal;
}

export interface Agent5Output {
  plan: ResourceDeploymentPlan;
  trace: AgentTraceEntry;
}

export async function runAgent5ResponsePlanning(input: Agent5Input): Promise<Agent5Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 5 execution cancelled.', 'AbortError');
  }
  if (input.priorityZones.length === 0) {
    throw new Error('Agent 5 requires prioritized zones from Agent 4.');
  }

  const initial: ResourceInventory = {
    ...(input.inventoryOverride ?? input.scenario.inventory),
  };

  // Enforce non-negative finite inventory
  const remaining: ResourceInventory = {
    rescueTeams: Math.max(0, Math.floor(initial.rescueTeams)),
    medicalTeams: Math.max(0, Math.floor(initial.medicalTeams)),
    ambulances: Math.max(0, Math.floor(initial.ambulances)),
    rescueBoats: Math.max(0, Math.floor(initial.rescueBoats)),
    reliefSupplyKits: Math.max(0, Math.floor(initial.reliefSupplyKits)),
    medicalSupplyKits: Math.max(0, Math.floor(initial.medicalSupplyKits)),
    emergencyShelterCapacity: Math.max(0, Math.floor(initial.emergencyShelterCapacity)),
  };

  const allocatedTotals: ResourceInventory = {
    rescueTeams: 0,
    medicalTeams: 0,
    ambulances: 0,
    rescueBoats: 0,
    reliefSupplyKits: 0,
    medicalSupplyKits: 0,
    emergencyShelterCapacity: 0,
  };

  const isFloodScenario = input.scenario.id === 'scenario-a';
  const sortedZones = [...input.priorityZones].sort((a, b) => a.priority_rank - b.priority_rank);
  const assignedZones = new Set<string>();

  const allocations: ResourceAllocationItem[] = [];
  const unmetNeedsSummary: string[] = [];
  const inaccessibleZones: string[] = [];

  for (const zone of sortedZones) {
    if (assignedZones.has(zone.zone_id)) {
      continue; // prevent duplicate assignment
    }
    assignedZones.add(zone.zone_id);

    const isCritical = zone.classification === 'Critical';
    const isHigh = zone.classification === 'High';
    const isInaccessible = zone.operational_feasibility === 'Inaccessible';

    // Target demand per zone based on priority classification (no fabricated casualties)
    const desiredRescueTeams = isCritical ? 2 : isHigh ? 1 : 1;
    const desiredMedicalTeams = isCritical ? 2 : isHigh ? 1 : 0;
    const desiredAmbulances = isInaccessible ? 0 : isCritical ? 2 : isHigh ? 1 : 1;
    const desiredBoats = isFloodScenario ? (isCritical ? 2 : 1) : 0;
    const desiredReliefKits = isCritical ? 120 : isHigh ? 80 : 40;
    const desiredMedicalKits = isCritical ? 60 : isHigh ? 35 : 15;
    const desiredShelterCap = isCritical ? 160 : isHigh ? 100 : 50;

    // Road-inaccessible zones cannot receive ground ambulances directly;
    // rescue teams/boats/supplies are flagged as air/foot/boat-contingent or unmet
    const canGroundDeploy = !isInaccessible;

    const allocRescue = canGroundDeploy || isFloodScenario
      ? Math.min(desiredRescueTeams, remaining.rescueTeams)
      : 0;
    const allocMedical = canGroundDeploy
      ? Math.min(desiredMedicalTeams, remaining.medicalTeams)
      : 0;
    const allocAmbulances = canGroundDeploy
      ? Math.min(desiredAmbulances, remaining.ambulances)
      : 0;
    const allocBoats = isFloodScenario
      ? Math.min(desiredBoats, remaining.rescueBoats)
      : 0;
    const allocRelief = canGroundDeploy || isFloodScenario
      ? Math.min(desiredReliefKits, remaining.reliefSupplyKits)
      : 0;
    const allocMedKits = canGroundDeploy || isFloodScenario
      ? Math.min(desiredMedicalKits, remaining.medicalSupplyKits)
      : 0;
    const allocShelter = Math.min(desiredShelterCap, remaining.emergencyShelterCapacity);

    // Deduct strictly from remaining inventory
    remaining.rescueTeams -= allocRescue;
    remaining.medicalTeams -= allocMedical;
    remaining.ambulances -= allocAmbulances;
    remaining.rescueBoats -= allocBoats;
    remaining.reliefSupplyKits -= allocRelief;
    remaining.medicalSupplyKits -= allocMedKits;
    remaining.emergencyShelterCapacity -= allocShelter;

    allocatedTotals.rescueTeams += allocRescue;
    allocatedTotals.medicalTeams += allocMedical;
    allocatedTotals.ambulances += allocAmbulances;
    allocatedTotals.rescueBoats += allocBoats;
    allocatedTotals.reliefSupplyKits += allocRelief;
    allocatedTotals.medicalSupplyKits += allocMedKits;
    allocatedTotals.emergencyShelterCapacity += allocShelter;

    const unmet: string[] = [];
    if (isInaccessible) {
      inaccessibleZones.push(zone.zone_name);
      unmet.push(
        'No verified feasible ground route; ambulances withheld pending engineering clearance or aerial/boat access.'
      );
    }
    if (allocRescue < desiredRescueTeams) {
      unmet.push(`Rescue team shortfall (${desiredRescueTeams - allocRescue} team(s) unavailable).`);
    }
    if (allocMedical < desiredMedicalTeams) {
      unmet.push(`Medical team shortfall (${desiredMedicalTeams - allocMedical} team(s) unavailable).`);
    }
    if (canGroundDeploy && allocAmbulances < desiredAmbulances) {
      unmet.push(`Ambulance shortfall (${desiredAmbulances - allocAmbulances} unit(s) unavailable).`);
    }
    if (isFloodScenario && allocBoats < desiredBoats) {
      unmet.push(`Rescue boat shortfall (${desiredBoats - allocBoats} vessel(s) unavailable).`);
    }
    if (allocRelief < desiredReliefKits) {
      unmet.push(`Relief supply shortfall (${desiredReliefKits - allocRelief} kit(s) short).`);
    }
    if (allocMedKits < desiredMedicalKits) {
      unmet.push(`Medical kit shortfall (${desiredMedicalKits - allocMedKits} kit(s) short).`);
    }
    if (allocShelter < desiredShelterCap) {
      unmet.push(`Shelter capacity shortfall (${desiredShelterCap - allocShelter} spaces short).`);
    }

    for (const u of unmet) {
      unmetNeedsSummary.push(`${zone.zone_name}: ${u}`);
    }

    const routeSummary =
      zone.operational_feasibility === 'Feasible'
        ? 'Simulated route over verified-open road segments (requires field confirmation).'
        : zone.operational_feasibility === 'Constrained'
        ? 'Constrained route: bypasses blocked arteries; unverified secondary segments require scouting.'
        : 'No verified feasible route: road access blocked or unverified.';

    allocations.push({
      allocation_id: `ALLOC-${zone.priority_rank}`,
      zone_id: zone.zone_id,
      zone_name: zone.zone_name,
      priority_rank: zone.priority_rank,
      rescue_teams: allocRescue,
      medical_teams: allocMedical,
      ambulances: allocAmbulances,
      rescue_boats: allocBoats,
      relief_supply_kits: allocRelief,
      medical_supply_kits: allocMedKits,
      shelter_capacity_allocated: allocShelter,
      route_feasible: !isInaccessible,
      route_summary: routeSummary,
      rationale: `Rank #${zone.priority_rank} (${zone.classification}, score ${zone.priority_score}). ${zone.evidence_summary}`,
      unmet_needs: unmet,
      approval_status: 'Pending Human Approval',
      requires_human_review: true,
    });
  }

  // Utilization across core vehicle/team units + kits normalized
  const totalUnitCapacity =
    initial.rescueTeams +
    initial.medicalTeams +
    initial.ambulances +
    initial.rescueBoats;
  const totalUnitAllocated =
    allocatedTotals.rescueTeams +
    allocatedTotals.medicalTeams +
    allocatedTotals.ambulances +
    allocatedTotals.rescueBoats;

  const utilizationPercent =
    totalUnitCapacity > 0
      ? Number(((totalUnitAllocated / totalUnitCapacity) * 100).toFixed(1))
      : 0;

  const plan: ResourceDeploymentPlan = {
    initial_inventory: initial,
    allocated_totals: allocatedTotals,
    remaining_inventory: remaining,
    utilization_percent: utilizationPercent,
    allocations,
    unmet_needs_summary: unmetNeedsSummary,
    inaccessible_zones: inaccessibleZones,
    advisory_disclaimer:
      'Advisory simulated plan only. Do not dispatch personnel without qualified human approval and field route verification.',
  };

  const duration = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
  );

  return {
    plan,
    trace: {
      agent_id: 'agent-5',
      agent_name: 'Agent 5 · Emergency Response Planning',
      status: 'completed',
      progress_percent: 100,
      duration_ms: duration,
      input_summary: `${sortedZones.length} prioritized zones + inventory (${initial.rescueTeams} rescue, ${initial.medicalTeams} medical, ${initial.ambulances} ambulances, ${initial.rescueBoats} boats).`,
      output_summary: `Generated ${allocations.length} advisory allocations (${utilizationPercent}% primary unit utilization); flagged ${unmetNeedsSummary.length} unmet need(s) and ${inaccessibleZones.length} inaccessible zone(s).`,
      evidence_references: allocations.map((a) => `${a.allocation_id}:${a.zone_id}`),
      decision_rationale:
        'Enforced strict inventory conservation, zero over-allocation, and road-accessibility constraints with mandatory human approval.',
      data_provenance: 'Deterministic Local Pipeline',
      error_message: null,
    },
  };
}
