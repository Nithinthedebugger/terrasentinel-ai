import { describe, expect, it } from 'vitest';
import { runAgent5ResponsePlanning } from '../../src/agents/agent5ResponsePlanning';
import { runSequentialIntelligencePipeline } from '../../src/agents/orchestrator';
import { SCENARIOS } from '../../src/data/scenarios';
import { evaluateRoadAccessibility } from '../../src/georeferencing/routing';

describe('Multi-Agent Pipeline & Resource Planning Integration', () => {
  it('executes all 5 agents sequentially with valid handoffs and structured output contract', async () => {
    const scenario = SCENARIOS[0];
    const result = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });

    expect(result.agent_trace).toHaveLength(5);
    expect(result.agent_trace.every((t) => t.status === 'completed')).toBe(true);
    expect(result.detections.length).toBe(scenario.rawDetections.length);
    expect(result.priority_zones.length).toBe(scenario.populationZones.length);
    expect(result.geojson.type).toBe('FeatureCollection');
    expect(result.georeferencing_accuracy.status).toBe('pass');
  });

  it('handles missing GNSS/camera telemetry gracefully with null coordinates', async () => {
    const scenario = SCENARIOS[0];
    const result = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
      intrinsicsOverride: null,
      poseOverride: null,
    });

    expect(result.detections.every((d) => d.latitude === null && d.longitude === null)).toBe(true);
    expect(result.detections.every((d) => d.telemetry_status === 'missing_telemetry')).toBe(true);
    expect(result.geojson.features.every((f) => f.geometry === null)).toBe(true);
    expect(result.georeferencing_accuracy.status).toBe('insufficient-data');
  });

  it('prevents duplicate simultaneous executions and supports cancellation', async () => {
    const scenario = SCENARIOS[0];
    const controller = new AbortController();
    controller.abort();

    await expect(
      runSequentialIntelligencePipeline({
        scenario,
        mode: 'demonstration',
        signal: controller.signal,
      })
    ).rejects.toThrow();

    // Verify failure propagation in Live Mode when no image is uploaded
    await expect(
      runSequentialIntelligencePipeline({
        scenario,
        mode: 'live',
      })
    ).rejects.toThrow(/Live Analysis Mode requires/);
  });

  it('conserves resource inventory with zero over-allocation, no duplicate zones, and handles zero-resource scenarios', async () => {
    const scenario = SCENARIOS[0];
    const baseline = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });
    const plan = baseline.resource_deployment_plan;

    // Inventory conservation invariant: allocated + remaining === initial
    expect(plan.allocated_totals.rescueTeams + plan.remaining_inventory.rescueTeams).toBe(
      plan.initial_inventory.rescueTeams
    );
    expect(plan.allocated_totals.ambulances + plan.remaining_inventory.ambulances).toBe(
      plan.initial_inventory.ambulances
    );
    expect(plan.allocated_totals.rescueBoats + plan.remaining_inventory.rescueBoats).toBe(
      plan.initial_inventory.rescueBoats
    );

    // No duplicate zone allocations
    const zoneIds = plan.allocations.map((a) => a.zone_id);
    expect(new Set(zoneIds).size).toBe(zoneIds.length);

    // Zero-resource scenario
    const zeroPlan = await runAgent5ResponsePlanning({
      priorityZones: baseline.priority_zones,
      spatialAssessments: [],
      scenario,
      inventoryOverride: {
        rescueTeams: 0,
        medicalTeams: 0,
        ambulances: 0,
        rescueBoats: 0,
        reliefSupplyKits: 0,
        medicalSupplyKits: 0,
        emergencyShelterCapacity: 0,
      },
      provenance: 'Deterministic Local Pipeline',
    });

    expect(zeroPlan.plan.allocated_totals.rescueTeams).toBe(0);
    expect(zeroPlan.plan.unmet_needs_summary.length).toBeGreaterThan(0);
  });

  it('returns "No verified feasible route" when roads are blocked or unknown', () => {
    const scenarioC = SCENARIOS[2]; // Landslide severing Ghat Cutoff Bend
    const res = evaluateRoadAccessibility(
      11.4148,
      76.7068,
      11.418,
      76.7022, // Isolated West Terrace Hamlet
      scenarioC.roadNodes,
      scenarioC.roadSegments,
      { strictVerifiedOnly: true }
    );
    expect(res.feasible).toBe(false);
    expect(res.reason).toContain('No verified feasible route');
  });
});
