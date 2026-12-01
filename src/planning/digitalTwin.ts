import { runAgent4Prioritisation } from '../agents/agent4Prioritisation';
import { runAgent5ResponsePlanning } from '../agents/agent5ResponsePlanning';
import type {
  DamageAssessment,
  DigitalTwinComparison,
  DigitalTwinParams,
  DigitalTwinSummary,
  PriorityZone,
  RawDetection,
  ResourceDeploymentPlan,
  ResourceInventory,
  ScenarioDataset,
  SpatialAssessment,
} from '../types/domain';

export function getDefaultDigitalTwinParams(scenario: ScenarioDataset): DigitalTwinParams {
  return {
    severityMultiplier: 1.0,
    rescueTeams: scenario.inventory.rescueTeams,
    ambulances: scenario.inventory.ambulances,
    roadAccessibilityFactor: 1.0,
    populationVulnerabilityMultiplier: 1.0,
    shelterCapacityMultiplier: 1.0,
    reliefInventoryMultiplier: 1.0,
  };
}

function summarizeTwinState(
  zones: PriorityZone[],
  plan: ResourceDeploymentPlan
): DigitalTwinSummary {
  const avgScore =
    zones.length > 0
      ? Number(
          (zones.reduce((acc, z) => acc + z.priority_score, 0) / zones.length).toFixed(1)
        )
      : 0;
  const criticalCount = zones.filter((z) => z.classification === 'Critical').length;
  const feasibleZonesCount = zones.filter(
    (z) => z.operational_feasibility !== 'Inaccessible'
  ).length;
  const inaccessibleZonesCount = zones.filter(
    (z) => z.operational_feasibility === 'Inaccessible'
  ).length;

  const allocatedUnits =
    plan.allocated_totals.rescueTeams +
    plan.allocated_totals.medicalTeams +
    plan.allocated_totals.ambulances +
    plan.allocated_totals.rescueBoats;

  const totalZones = Math.max(1, zones.length);
  const coveredZones = plan.allocations.filter(
    (a) => a.rescue_teams > 0 || a.medical_teams > 0 || a.rescue_boats > 0 || a.shelter_capacity_allocated > 0
  ).length;
  const coveragePercent = Number(((coveredZones / totalZones) * 100).toFixed(1));

  return {
    totalPriorityScoreAvg: avgScore,
    criticalZoneCount: criticalCount,
    allocatedResourcesTotal: allocatedUnits,
    coveragePercent,
    shortageCount: plan.unmet_needs_summary.length,
    unmetNeedsCount: plan.unmet_needs_summary.length,
    feasibleZonesCount,
    inaccessibleZonesCount,
  };
}

export async function runDigitalTwinSimulation(
  scenario: ScenarioDataset,
  detections: RawDetection[],
  damageAssessments: DamageAssessment[],
  spatialAssessments: SpatialAssessment[],
  baselineZones: PriorityZone[],
  baselinePlan: ResourceDeploymentPlan,
  params: DigitalTwinParams
): Promise<DigitalTwinComparison> {
  const simulatedInventory: ResourceInventory = {
    rescueTeams: Math.max(0, Math.round(params.rescueTeams)),
    medicalTeams: scenario.inventory.medicalTeams,
    ambulances: Math.max(0, Math.round(params.ambulances)),
    rescueBoats: scenario.inventory.rescueBoats,
    reliefSupplyKits: Math.max(
      0,
      Math.round(scenario.inventory.reliefSupplyKits * params.reliefInventoryMultiplier)
    ),
    medicalSupplyKits: Math.max(
      0,
      Math.round(scenario.inventory.medicalSupplyKits * params.reliefInventoryMultiplier)
    ),
    emergencyShelterCapacity: Math.max(
      0,
      Math.round(scenario.inventory.emergencyShelterCapacity * params.shelterCapacityMultiplier)
    ),
  };

  const simAgent4 = await runAgent4Prioritisation({
    detections,
    damageAssessments,
    spatialAssessments,
    scenario,
    provenance: 'Deterministic Local Pipeline',
    severityMultiplier: params.severityMultiplier,
    vulnerabilityMultiplier: params.populationVulnerabilityMultiplier,
    roadAccessibilityFactor: params.roadAccessibilityFactor,
  });

  const simAgent5 = await runAgent5ResponsePlanning({
    priorityZones: simAgent4.priorityZones,
    spatialAssessments,
    scenario,
    inventoryOverride: simulatedInventory,
    provenance: 'Deterministic Local Pipeline',
  });

  return {
    baseline: summarizeTwinState(baselineZones, baselinePlan),
    simulated: summarizeTwinState(simAgent4.priorityZones, simAgent5.plan),
    simulatedZones: simAgent4.priorityZones,
    simulatedPlan: simAgent5.plan,
    disclaimer:
      'Simplified What-If decision-support simulation for parameter sensitivity exploration; not a validated physical or disaster forecasting model.',
  };
}
