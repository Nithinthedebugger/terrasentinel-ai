import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAgent5ResponsePlanning } from '../../src/agents/agent5ResponsePlanning';
import {
  runPipelineWithResult,
  runSequentialIntelligencePipeline,
} from '../../src/agents/orchestrator';
import { SCENARIOS } from '../../src/data/scenarios';
import { evaluateRoadAccessibility } from '../../src/georeferencing/routing';

describe('Multi-Agent Pipeline & Resource Planning Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('executes all 5 agents sequentially with valid handoffs, input_references, and structured output contract', async () => {
    const scenario = SCENARIOS[0];
    const result = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });

    expect(result.agent_trace).toHaveLength(5);
    expect(result.agent_trace.every((t) => t.status === 'completed')).toBe(true);
    expect(result.agent_trace.every((t) => t.input_references.length > 0)).toBe(true);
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

  it('prevents duplicate simultaneous executions, supports cancellation, and blocks downstream on upstream failure', async () => {
    const scenario = SCENARIOS[0];
    const controller = new AbortController();
    controller.abort();

    const cancelledRes = await runPipelineWithResult({
      scenario,
      mode: 'demonstration',
      signal: controller.signal,
    });
    expect(cancelledRes.status).toBe('cancelled');
    expect(cancelledRes.trace.every((t) => t.status === 'cancelled')).toBe(true);

    // Failure propagation in Live Mode when no image is uploaded
    const failedRes = await runPipelineWithResult({
      scenario,
      mode: 'live',
    });
    expect(failedRes.status).toBe('failed');
    if (failedRes.status === 'failed') {
      expect(failedRes.failed_agent_id).toBe('agent-1');
      expect(failedRes.error).toContain('Live Analysis Mode requires');
      expect(failedRes.trace[0].status).toBe('failed');
      expect(failedRes.trace[1].status).toBe('failed');
      expect(failedRes.trace[4].output_summary).toContain('Blocked due to upstream failure');
    }

    // Real concurrent execution lock check using a delayed mocked fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                new Response(
                  JSON.stringify({
                    detections: [],
                    commander_briefing: ['Delayed ok'],
                    telemetry_caveats: ['Test'],
                  }),
                  { status: 200, headers: { 'Content-Type': 'application/json' } }
                )
              ),
            40
          )
        )
    );

    const firstRun = runSequentialIntelligencePipeline({
      scenario,
      mode: 'live',
      uploadedImageBase64: 'AAAA',
      uploadedImageMimeType: 'image/png',
      uploadedImageDimensions: { width: 1280, height: 720 },
      userConsentedToExternalAi: true,
    });

    await expect(
      runSequentialIntelligencePipeline({
        scenario,
        mode: 'demonstration',
      })
    ).rejects.toThrow(/Duplicate execution prevented/);

    const completed = await firstRun;
    expect(completed.data_provenance).toBe('Live Gemini Multimodal Analysis');
  });

  it('executes Live Gemini mocked fetch success and rejects malformed JSON or server errors without silent fallback', async () => {
    const scenario = SCENARIOS[0];

    // Mock 200 valid Gemini payload
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detections: [
            {
              detection_id: 'GEM-01',
              object_class: 'building',
              bounding_box: [100, 120, 180, 140],
              confidence: 0.91,
              visual_evidence: 'Collapsed masonry roof observed.',
              uncertainty_indicators: ['Shadow occlusion'],
              damage_severity: 'Destroyed',
              observable_changes: 'Roof collapse compared to pre-event frame.',
              requires_human_review: true,
            },
          ],
          commander_briefing: ['1 destroyed building detected.'],
          telemetry_caveats: ['Single-frame Gemini analysis.'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const okRes = await runPipelineWithResult({
      scenario,
      mode: 'live',
      uploadedImageBase64: 'AAAA',
      uploadedImageMimeType: 'image/jpeg',
      uploadedImageDimensions: { width: 1280, height: 720 },
      userConsentedToExternalAi: true,
    });
    expect(okRes.status).toBe('completed');
    if (okRes.status === 'completed') {
      expect(okRes.data.detections[0].detection_id).toBe('GEM-01');
      expect(okRes.data.data_provenance).toBe('Live Gemini Multimodal Analysis');
    }

    // Mock 502 error from backend
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Gemini returned malformed JSON' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const errRes = await runPipelineWithResult({
      scenario,
      mode: 'live',
      uploadedImageBase64: 'AAAA',
      uploadedImageMimeType: 'image/jpeg',
      uploadedImageDimensions: { width: 1280, height: 720 },
      userConsentedToExternalAi: true,
    });
    expect(errRes.status).toBe('failed');
    if (errRes.status === 'failed') {
      expect(errRes.error).toContain('malformed JSON');
    }
  });

  it('conserves resource inventory with zero over-allocation, no duplicate zones, and handles zero-resource scenarios', async () => {
    const scenario = SCENARIOS[0];
    const baseline = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });
    const plan = baseline.resource_deployment_plan;

    expect(plan.allocated_totals.rescueTeams + plan.remaining_inventory.rescueTeams).toBe(
      plan.initial_inventory.rescueTeams
    );
    expect(plan.allocated_totals.ambulances + plan.remaining_inventory.ambulances).toBe(
      plan.initial_inventory.ambulances
    );
    expect(plan.allocated_totals.rescueBoats + plan.remaining_inventory.rescueBoats).toBe(
      plan.initial_inventory.rescueBoats
    );

    const zoneIds = plan.allocations.map((a) => a.zone_id);
    expect(new Set(zoneIds).size).toBe(zoneIds.length);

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
    const scenarioC = SCENARIOS[2];
    const res = evaluateRoadAccessibility(
      11.4148,
      76.7068,
      11.418,
      76.7022,
      scenarioC.roadNodes,
      scenarioC.roadSegments,
      { strictVerifiedOnly: true }
    );
    expect(res.feasible).toBe(false);
    expect(res.reason).toContain('No verified feasible route');
  });
});
