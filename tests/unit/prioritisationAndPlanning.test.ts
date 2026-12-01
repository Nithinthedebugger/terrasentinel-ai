import { describe, expect, it } from 'vitest';
import { runAgent2DamageAnalysis } from '../../src/agents/agent2DamageAnalysis';
import { runAgent3SpatialReasoning } from '../../src/agents/agent3SpatialReasoning';
import { runAgent4Prioritisation } from '../../src/agents/agent4Prioritisation';
import { runAgent5ResponsePlanning } from '../../src/agents/agent5ResponsePlanning';
import { SCENARIOS } from '../../src/data/scenarios';
import { getDefaultDigitalTwinParams, runDigitalTwinSimulation } from '../../src/planning/digitalTwin';
import type { RawDetection, ScenarioDataset } from '../../src/types/domain';

describe('Prioritisation, Resource Planning, and Digital Twin Unit Logic', () => {
  it('handles empty detection datasets cleanly in Agent 2 and Agent 3', async () => {
    const scenario = SCENARIOS[0];
    const a2 = await runAgent2DamageAnalysis({
      detections: [],
      scenario,
      provenance: 'User Uploaded Telemetry',
    });
    expect(a2.assessments).toEqual([]);
    expect(a2.trace.output_summary).toContain('Empty detection dataset');

    const a3 = await runAgent3SpatialReasoning({
      detections: [],
      damageAssessments: [],
      scenario,
      provenance: 'User Uploaded Telemetry',
    });
    expect(a3.spatialAssessments).toEqual([]);
    expect(a3.benchmark.status).toBe('pass');
  });

  it('classifies low-confidence detections without pre_damage_hint as Unknown', async () => {
    const scenario = SCENARIOS[0];
    const lowConfDet: RawDetection = {
      detection_id: 'LOW-1',
      object_class: 'building',
      bounding_box: [100, 100, 80, 60],
      confidence: 0.3,
      image_width: 1280,
      image_height: 720,
      sensor_modality: 'Optical',
      timestamp: '2026-11-30T08:15:00Z',
      visual_evidence: 'Faint roof outline under haze',
      uncertainty_indicators: ['Heavy cloud haze'],
    };

    const a2 = await runAgent2DamageAnalysis({
      detections: [lowConfDet],
      scenario,
      provenance: 'User Uploaded Telemetry',
    });
    expect(a2.assessments[0].damage_severity).toBe('Unknown');
    expect(a2.assessments[0].uncertainty_notes).toContain('Low detection confidence');
    expect(a2.assessments[0].requires_human_review).toBe(true);
  });

  it('enforces deterministic multi-level tie-breaking and score clamping [0..100] in Agent 4', async () => {
    const baseScenario = SCENARIOS[0];
    const tieScenario: ScenarioDataset = {
      ...baseScenario,
      populationZones: [
        {
          id: 'zone-b',
          name: 'Zone B',
          vulnerabilityIndex: 0.5,
          criticalInfrastructureNearby: false,
          infrastructureImpactScore: 0.5,
          polygon: [],
          description: 'Identical metrics zone B',
        },
        {
          id: 'zone-a',
          name: 'Zone A',
          vulnerabilityIndex: 0.5,
          criticalInfrastructureNearby: false,
          infrastructureImpactScore: 0.5,
          polygon: [],
          description: 'Identical metrics zone A',
        },
      ],
    };

    const a4 = await runAgent4Prioritisation({
      detections: [],
      damageAssessments: [],
      spatialAssessments: [],
      scenario: tieScenario,
      provenance: 'Deterministic Local Pipeline',
      severityMultiplier: 5,
      vulnerabilityMultiplier: 5,
    });

    expect(a4.priorityZones).toHaveLength(2);
    // Clamped to <= 100
    expect(a4.priorityZones[0].priority_score).toBeLessThanOrEqual(100);
    expect(a4.priorityZones[0].priority_score).toBeGreaterThanOrEqual(0);
    // Alphabetical zone_id tie-breaker puts zone-a before zone-b
    expect(a4.priorityZones[0].zone_id).toBe('zone-a');
    expect(a4.priorityZones[0].priority_rank).toBe(1);
    expect(a4.priorityZones[1].zone_id).toBe('zone-b');
    expect(a4.priorityZones[1].priority_rank).toBe(2);
  });

  it('withholds rescue boats on non-flood terrain (Earthquake/Landslide) even if inventory > 0', async () => {
    const eqScenario = SCENARIOS[1];
    const a4 = await runAgent4Prioritisation({
      detections: eqScenario.rawDetections,
      damageAssessments: [],
      spatialAssessments: [],
      scenario: eqScenario,
      provenance: 'Deterministic Local Pipeline',
    });

    const a5 = await runAgent5ResponsePlanning({
      priorityZones: a4.priorityZones,
      spatialAssessments: [],
      scenario: eqScenario,
      inventoryOverride: {
        ...eqScenario.inventory,
        rescueBoats: 3, // Supply boats on earthquake scenario
      },
      provenance: 'Deterministic Local Pipeline',
    });

    expect(a5.plan.allocated_totals.rescueBoats).toBe(0);
    expect(a5.plan.remaining_inventory.rescueBoats).toBe(3);
    expect(a5.plan.unmet_needs_summary.some((u) => u.includes('incompatible with marine vessel'))).toBe(true);
  });

  it('recalculates Digital Twin outcomes across severity, rescue team, and road accessibility sliders', async () => {
    const scenario = SCENARIOS[0];
    const a2 = await runAgent2DamageAnalysis({
      detections: scenario.rawDetections,
      scenario,
      provenance: 'Synthetic Demonstration Fixture',
    });
    const a3 = await runAgent3SpatialReasoning({
      detections: scenario.rawDetections,
      damageAssessments: a2.assessments,
      scenario,
      provenance: 'Synthetic Demonstration Fixture',
    });
    const a4 = await runAgent4Prioritisation({
      detections: scenario.rawDetections,
      damageAssessments: a2.assessments,
      spatialAssessments: a3.spatialAssessments,
      scenario,
      provenance: 'Synthetic Demonstration Fixture',
    });
    const a5 = await runAgent5ResponsePlanning({
      priorityZones: a4.priorityZones,
      spatialAssessments: a3.spatialAssessments,
      scenario,
      provenance: 'Synthetic Demonstration Fixture',
    });

    const baseParams = getDefaultDigitalTwinParams(scenario);
    const stressedCmp = await runDigitalTwinSimulation(
      scenario,
      scenario.rawDetections,
      a2.assessments,
      a3.spatialAssessments,
      a4.priorityZones,
      a5.plan,
      {
        ...baseParams,
        severityMultiplier: 1.4,
        rescueTeams: 1,
        roadAccessibilityFactor: 0.25,
      }
    );

    expect(stressedCmp.simulated.totalPriorityScoreAvg).toBeGreaterThanOrEqual(
      stressedCmp.baseline.totalPriorityScoreAvg
    );
    expect(stressedCmp.simulated.inaccessibleZonesCount).toBeGreaterThanOrEqual(
      stressedCmp.baseline.inaccessibleZonesCount
    );
    expect(stressedCmp.simulated.unmetNeedsCount).toBeGreaterThan(0);
  });
});
