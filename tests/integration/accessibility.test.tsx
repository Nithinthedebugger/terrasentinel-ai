// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';
import { UploadDropzone } from '../../src/components/UploadDropzone';
import { SCENARIOS } from '../../src/data/scenarios';
import { DigitalTwinPage } from '../../src/pages/DigitalTwinPage';
import { ResourcePlannerPage } from '../../src/pages/ResourcePlannerPage';
import { getDefaultDigitalTwinParams, runDigitalTwinSimulation } from '../../src/planning/digitalTwin';
import { runSequentialIntelligencePipeline } from '../../src/agents/orchestrator';
import App from '../../src/App';

describe('Real React Component Accessibility & Interaction Verification (axe-core + Testing Library)', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', geminiConfigured: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders UploadDropzone with proper aria-invalid / aria-describedby error linkage and passes axe-core', async () => {
    const { container } = render(
      <UploadDropzone
        mode="live"
        selectedModality="Optical"
        onSelectModality={() => undefined}
        userConsentedToExternalAi={false}
        onToggleConsent={() => undefined}
        onFileUpload={async () => undefined}
        onClearOverrides={() => undefined}
        uploadStatusMsg={null}
        uploadErrorMsg="Unsupported file type payload.exe"
        hasUploadedOverrides={false}
      />
    );

    const fileInput = screen.getByLabelText(/Upload disaster imagery/i);
    expect(fileInput.getAttribute('aria-invalid')).toBe('true');
    expect(fileInput.getAttribute('aria-describedby')).toBe('upload-error-message');
    expect(screen.getByRole('alert').textContent).toContain('Unsupported file type');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it('enforces accessible modal focus trap, Escape closing, focus restoration, and passes axe-core in ResourcePlannerPage', async () => {
    const scenario = SCENARIOS[0];
    const pipeline = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });
    const onSetApproval = vi.fn();

    const { container } = render(
      <ResourcePlannerPage
        plan={pipeline.resource_deployment_plan}
        onSetApproval={onSetApproval}
      />
    );

    const approveButtons = screen.getAllByRole('button', { name: /Approve \(Simulated\)/i });
    const firstTrigger = approveButtons[0];
    fireEvent.click(firstTrigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBe('approval-dialog-desc');

    const cancelBtn = screen.getByRole('button', { name: /^Cancel$/i });
    const confirmBtn = screen.getByRole('button', { name: /Confirm Simulated Approval/i });

    // Initial focus moves inside dialog
    expect(document.activeElement).toBe(cancelBtn);

    // Tab wraps within modal
    confirmBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(cancelBtn);

    // Shift+Tab wraps backwards within modal
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirmBtn);

    // Run axe-core with modal open
    const modalAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(modalAxe.violations).toEqual([]);

    // Escape closes modal and restores focus to trigger button
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(firstTrigger);

    // Confirm workflow updates approval status callback
    fireEvent.click(firstTrigger);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Simulated Approval/i }));
    expect(onSetApproval).toHaveBeenCalledWith('ALLOC-1', 'Approved (Simulated)');
  });

  it('recalculates DigitalTwinPage metrics interactively on slider change', async () => {
    const scenario = SCENARIOS[0];
    const pipeline = await runSequentialIntelligencePipeline({
      scenario,
      mode: 'demonstration',
    });
    const params = getDefaultDigitalTwinParams(scenario);
    const cmp = await runDigitalTwinSimulation(
      scenario,
      scenario.rawDetections,
      pipeline.detections.map((d) => ({
        detection_id: d.detection_id,
        damage_severity: d.damage_severity,
        observable_changes: d.observable_changes,
        evidence_summary: d.visual_evidence,
        uncertainty_notes: d.uncertainty_notes,
        requires_human_review: d.requires_human_review,
      })),
      pipeline.detections.map((d) => ({
        detection_id: d.detection_id,
        latitude: d.latitude,
        longitude: d.longitude,
        telemetry_status: d.telemetry_status,
        positional_uncertainty_meters: null,
        road_accessible: true,
        route_status: 'verified_open',
        nearest_hospital_name: null,
        nearest_hospital_distance_m: d.nearest_hospital_distance_m,
        nearest_shelter_name: null,
        nearest_shelter_distance_m: d.nearest_shelter_distance_m,
        critical_infrastructure_impact: 0.5,
        missing_geographic_info: [],
        route_path_coords: [],
      })),
      pipeline.priority_zones,
      pipeline.resource_deployment_plan,
      params
    );

    const onChangeParams = vi.fn();
    render(
      <DigitalTwinPage
        scenario={scenario}
        params={params}
        onChangeParams={onChangeParams}
        onResetParams={() => undefined}
        comparison={cmp}
      />
    );

    const severitySlider = screen.getByLabelText(/Disaster Severity Factor/i);
    fireEvent.change(severitySlider, { target: { value: '1.4' } });
    expect(onChangeParams).toHaveBeenCalledWith(
      expect.objectContaining({ severityMultiplier: 1.4 })
    );
  });

  it('catches rendering exceptions safely in ErrorBoundary and supports reset', () => {
    let shouldThrow = true;
    const Boom: React.FC = () => {
      if (shouldThrow) {
        throw new Error('Synthetic component crash');
      }
      return <div>Recovered safely</div>;
    };

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByRole('alert').textContent).toContain('Synthetic component crash');
    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: /Reset View/i }));
    expect(screen.getByText('Recovered safely')).toBeTruthy();
    errSpy.mockRestore();
  });

  it('renders full <App /> in JSDOM, completes demonstration pipeline, navigates pages, and passes axe-core', async () => {
    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Chennai Coastal Cyclone/i })).toBeTruthy();
    });

    const appAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(appAxe.violations).toEqual([]);

    // Navigate to Vision Intelligence Lab and verify Before/After comparison card
    fireEvent.click(screen.getByRole('button', { name: /Vision Intelligence/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Vision Intelligence Lab/i })).toBeTruthy();
      expect(screen.getByText(/Multi-Temporal Before \/ After Comparison/i)).toBeTruthy();
    });
  });
});
