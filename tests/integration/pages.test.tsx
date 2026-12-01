// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import App from '../../src/App';

describe('Full Multi-Page Navigation, Interactive Controls, and WCAG Audit', () => {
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

  it('walks through all 9 application pages, exercises interactive controls, and passes axe-core', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:dl');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Chennai Coastal Cyclone/i })).toBeTruthy();
    });

    // 1. Switch scenario via header selector
    const scenarioSelect = screen.getByLabelText(/Select disaster scenario/i);
    fireEvent.change(scenarioSelect, { target: { value: 'scenario-b' } });
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Earthquake Infrastructure Assessment/i })
      ).toBeTruthy();
    });

    // 2. Geospatial Intelligence page & route target selector
    fireEvent.click(screen.getByRole('button', { name: /Geospatial Intelligence/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Geospatial Intelligence/i })
      ).toBeTruthy();
    });
    const routeSelect = screen.getByLabelText(/Target Zone/i) as HTMLSelectElement;
    if (routeSelect.options.length > 1) {
      fireEvent.change(routeSelect, { target: { value: routeSelect.options[1].value } });
    }
    const geoAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(geoAxe.violations).toEqual([]);

    // 3. AI Agent Orchestrator page & JSON contract toggle
    fireEvent.click(screen.getByRole('button', { name: /AI Agent Orchestrator/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Multimodal AI Agent Orchestrator/i })
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Inspect JSON Contract/i }));
    expect(screen.getByRole('button', { name: /Hide JSON Contract/i })).toBeTruthy();
    const orchAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(orchAxe.violations).toEqual([]);

    // 4. Risk Prioritisation page & weight adjustment + reset
    fireEvent.click(screen.getByRole('button', { name: /Risk Prioritisation/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Explainable Rescue Priority Index/i })
      ).toBeTruthy();
    });
    const damageWeightSlider = screen.getByLabelText(/Damage Severity/i);
    fireEvent.change(damageWeightSlider, { target: { value: '0.45' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset Default Weights/i }));
    const riskAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(riskAxe.violations).toEqual([]);

    // 5. Disaster Digital Twin page & reset
    fireEvent.click(screen.getByRole('button', { name: /Disaster Digital Twin/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Disaster Digital Twin/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Reset Baseline/i }));

    // 6. Reports & Exports page & preview tabs + download
    fireEvent.click(screen.getByRole('button', { name: /Reports and Exports/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Reports & Exports/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('tab', { name: /CSV Table/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Commander Briefing/i }));
    const downloadBtns = screen.getAllByRole('button', { name: /Download/i });
    fireEvent.click(downloadBtns[0]);
    expect(createObjectURL).toHaveBeenCalled();
    const reportsAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(reportsAxe.violations).toEqual([]);

    // 7. System Settings page & toggles/sliders
    fireEvent.click(screen.getByRole('button', { name: /System Settings/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /System Settings & Edge Architecture/i })
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Live Analysis Mode/i }));
    fireEvent.click(screen.getByRole('button', { name: /Demonstration Mode/i }));
    fireEvent.click(screen.getByLabelText(/Enable optional OpenStreetMap basemap tiles/i));
    fireEvent.change(screen.getByLabelText(/Max Resized Image Dimension/i), { target: { value: '640' } });
    const settingsAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(settingsAxe.violations).toEqual([]);

    // 8. Vision Intelligence Lab & feed mode switcher + zoom/annotations + JSON upload override
    fireEvent.click(screen.getByRole('button', { name: /Vision Intelligence/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Vision Intelligence Lab/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /SAR \(Simulated\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Hyperspectral \(Simulated\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /UAV Frame/i }));
    fireEvent.click(screen.getByRole('button', { name: /Annotations: Visible/i }));
    fireEvent.click(screen.getByRole('button', { name: /Zoom in imagery/i }));
    fireEvent.click(screen.getByRole('button', { name: /Reset imagery zoom and pan/i }));

    fireEvent.change(screen.getByLabelText(/Feed Modality/i), { target: { value: 'UAV' } });
    const jsonPayload = JSON.stringify({
      gnssPose: { latitude: 13.06, longitude: 80.24, altitudeAglMeters: 110, yawDeg: 45, pitchDeg: -80, rollDeg: 0 },
      cameraIntrinsics: {
        focalLengthMm: 24,
        sensorWidthMm: 36,
        sensorHeightMm: 24,
        imageWidth: 1280,
        imageHeight: 720,
        principalPointX: 640,
        principalPointY: 360,
      },
    });
    const telemetryFile = new File([jsonPayload], 'telemetry.json', { type: 'application/json' });
    const fileInput = screen.getByLabelText(/Upload disaster imagery/i);
    fireEvent.change(fileInput, { target: { files: [telemetryFile] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reset to Scenario/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Reset to Scenario/i }));

    // Toggle sidebar collapse button
    const collapseBtn = screen.getByRole('button', { name: /Collapse sidebar/i });
    fireEvent.click(collapseBtn);
    expect(screen.getByRole('button', { name: /Expand sidebar/i })).toBeTruthy();

    const visionAxe = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(visionAxe.violations).toEqual([]);
  }, 15000);
});
