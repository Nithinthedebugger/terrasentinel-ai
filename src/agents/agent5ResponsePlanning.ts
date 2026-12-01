import { RESOURCE_DEMAND_PROFILE } from '../config/constants';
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

function sanitizeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export async function runAgent5ResponsePlanning(input: Agent5Input): Promise<Agent5Output> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (input.signal?.aborted) {
    throw new DOMException('Agent 5 execution cancelled.', 'AbortError');
  }
  if (input.priorityZones.length === 0) {
    throw new Error('Agent 5 requires prioritized zones from Agent 4.');
  }

  const rawInitial = input.inventoryOverride ?? input.scenario.inventory;
  const initial: ResourceInventory = {
    rescueTeams: sanitizeCount(rawInitial.rescueTeams),
    medicalTeams: sanitizeCount(rawInitial.medicalTeams),
    ambulances: sanitizeCount(rawInitial.ambulances),
    rescueBoats: sanitizeCount(rawInitial.rescueBoats),
    reliefSupplyKits: sanitizeCount(rawInitial.reliefSupplyKits),
    medicalSupplyKits: sanitizeCount(rawInitial.medicalSupplyKits),
    emergencyShelterCapacity: sanitizeCount(rawInitial.emergencyShelterCapacity),
  };

  const remaining: ResourceInventory = { ...initial };

  const allocatedTotals: ResourceInventory = {
    rescueTeams: 0,
    medicalTeams: 0,
    ambulances: 0,
    rescueBoats: 0,
    reliefSupplyKits: 0,
    medicalSupplyKits: 0,
    emergencyShelterCapacity: 0,
  };

  const isFloodTerrainCompatible =
    input.scenario.id === 'scenario-a' ||
    input.scenario.disasterType.toLowerCase().includes('flood') ||
    input.scenario.disasterType.toLowerCase().includes('cyclone');

  const sortedZones = [...input.priorityZones].sort((a, b) => a.priority_rank - b.priority_rank);
  const assignedZones = new Set<string>();

  const allocations: ResourceAllocationItem[] = [];
  const unmetNeedsSummary: string[] = [];
  const inaccessibleZones: string[] = [];

  for (const zone of sortedZones) {
    if (assignedZones.has(zone.zone_id)) {
      continue;
    }
    assignedZones.add(zone.zone_id);

    const profile = RESOURCE_DEMAND_PROFILE[zone.classification];
    const isInaccessible = zone.operational_feasibility === 'Inaccessible';

    const desiredRescueTeams = profile.rescueTeams;
    const desiredMedicalTeams = profile.medicalTeams;
    const desiredAmbulances = isInaccessible ? 0 : profile.ambulances;
    const desiredBoats = isFloodTerrainCompatible ? profile.boats : 0;
    const desiredReliefKits = profile.reliefKits;
    const desiredMedicalKits = profile.medicalKits;
    const desiredShelterCap = profile.shelterCap;

    const canGroundDeploy = !isInaccessible;

    const allocRescue =
      canGroundDeploy || isFloodTerrainCompatible
        ? Math.min(desiredRescueTeams, remaining.rescueTeams)
        : 0;
    const allocMedical = canGroundDeploy
      ? Math.min(desiredMedicalTeams, remaining.medicalTeams)
      : 0;
    const allocAmbulances = canGroundDeploy
      ? Math.min(desiredAmbulances, remaining.ambulances)
      : 0;
    const allocBoats = isFloodTerrainCompatible
      ? Math.min(desiredBoats, remaining.rescueBoats)
      : 0;
    const allocRelief =
      canGroundDeploy || isFloodTerrainCompatible
        ? Math.min(desiredReliefKits, remaining.reliefSupplyKits)
        : 0;
    const allocMedKits =
      canGroundDeploy || isFloodTerrainCompatible
        ? Math.min(desiredMedicalKits, remaining.medicalSupplyKits)
        : 0;
    const allocShelter = Math.min(desiredShelterCap, remaining.emergencyShelterCapacity);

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
    if (!isFloodTerrainCompatible && initial.rescueBoats > 0) {
      unmet.push(
        `Rescue boats withheld: terrain (${input.scenario.disasterType}) is incompatible with marine vessel deployment.`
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
    if (isFloodTerrainCompatible && allocBoats < desiredBoats) {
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
      input_references: sortedZones.map((z) => `agent-4:${z.zone_id}`),
      input_summary: `${sortedZones.length} prioritized zones + inventory (${initial.rescueTeams} rescue, ${initial.medicalTeams} medical, ${initial.ambulances} ambulances, ${initial.rescueBoats} boats).`,
      output_summary: `Generated ${allocations.length} advisory allocations (${utilizationPercent}% primary unit utilization); flagged ${unmetNeedsSummary.length} unmet need(s) and ${inaccessibleZones.length} inaccessible zone(s).`,
      evidence_references: allocations.map((a) => `${a.allocation_id}:${a.zone_id}`),
      decision_rationale:
        'Enforced strict inventory conservation, zero over-allocation, terrain/vessel compatibility, and road-accessibility constraints with mandatory human approval.',
      data_provenance: 'Deterministic Local Pipeline',
      error_message: null,
    },
  };
}
