# TerraSentinel AI

**Observe. Understand. Protect.**  
*Agentic Earth Observation & Emergency Response Intelligence System* (PromptWars × TechSpark — Round 2)

## Project Overview

TerraSentinel AI transforms satellite imagery, UAV frames/video, GNSS telemetry, camera intrinsic parameters, and road-network geography into evidence-grounded disaster intelligence through five sequential, communicating TypeScript AI agents.

## Problem Statement

**Agentic AI-Powered Disaster Assessment and Emergency Response System** — unifying multimodal remote sensing interpretation, deterministic georeferencing, explainable rescue prioritization, and constraint-aware emergency resource planning without fabricating measurements or silently substituting synthetic results for failed live inference.

## Key Features

1. **Disaster Command Centre**: Shared-state operational metrics (detected objects, people, vehicles, affected buildings, blocked roads, critical zones, response inventory, georeferencing MPE), Leaflet tactical map, severity chart, agent execution status, and multisensor timeline.
2. **Three Explicit Demonstration Scenarios**:
   - **Scenario A**: Chennai Coastal Cyclone and Urban Flood (`SCENARIO-A`)
   - **Scenario B**: Earthquake Infrastructure Assessment (`SCENARIO-B`)
   - **Scenario C**: Landslide and Road Accessibility Assessment (`SCENARIO-C`)
3. **Multimodal Ingestion & Pre/Post Comparison**:
   - Validated drag-and-drop ingestion for JPEG/PNG/WebP images, MP4/WebM/MOV UAV video (cancellable HTML5 `<video>` + `<canvas>` frame sampling with measured `processingDurationMs`), JSON telemetry, CSV detections, and RFC 7946 GeoJSON, plus downloadable templates.
   - Optional user-uploaded **Pre-Disaster Baseline Image** alongside synthetic baseline comparison, with explicit provenance tags distinguishing real image/canvas-capable feeds from metadata/canvas-simulated SAR and Hyperspectral layers.
4. **Sequential Five-Agent Orchestrator**:
   - **Agent 1 (Image Interpretation)**: Optional server-side Gemini multimodal (`gemini-4-hydrogen`) with strict `responseSchema` and abortable 35 s client timeout, or deterministic local validation in Demonstration Mode.
   - **Agent 2 (Damage Analysis)**: Pre/post visual comparison grading (`Intact | Minor | Major | Destroyed | Unknown`), classifying unhinted low-confidence (`< 0.45`) detections as `Unknown` and flagging items for human review.
   - **Agent 3 (Spatial Reasoning & Georeferencing)**: Deterministic pinhole-camera projection in ENU/WGS84 (`WGS84_CONSTANTS`) + Dijkstra road accessibility excluding blocked segments.
   - **Agent 4 (Rescue Prioritisation)**: Explainable Rescue Priority Index (`0–100`) with deterministic tie-breaking (`priority_score` → `urgency_score` → `damage_severity` → `zone_id`) decoupling urgency from operational feasibility.
   - **Agent 5 (Emergency Response Planning)**: Constraint-aware allocation conserving inventory, enforcing flood-only rescue boat terrain compatibility, and flagging unmet needs and inaccessible zones.
   - Typed `AgentExecutionResult` discriminated union (`completed` / `failed` / `cancelled`) and `input_references` lineage across all five stages.
5. **Vision Intelligence Lab**: Original/annotated viewer, interactive SVG bounding boxes, class filters, zoom/pan, Before/After comparison slider, synthetic SAR/Hyperspectral canvas renderings, UAV frame playback with sampled-frame disclaimer and per-frame CSV/JSON export.
6. **Geospatial Intelligence & Benchmark Panel**: Offline-capable Leaflet vector map decomposed into `mapLayers.ts` + synchronized `GeospatialDetectionTable.tsx`, plus independent checkpoint MPE / RMSE evaluation (`< 10 m` target).
7. **Disaster Digital Twin**: Interactive What-If Simulation Lab comparing baseline vs modified severity, teams, ambulances, road access, vulnerability, shelter capacity, and relief inventory.
8. **Exports & Reports**: One-click RFC 7946 GeoJSON (`geometry: null` for missing coordinates), formula-injection-protected CSV, Commander Briefing, Agent Trace, Georeferencing Accuracy, Resource Allocation, and Digital Twin Comparison reports.

## Technology Stack

- React 19 + TypeScript 7 (`tsc --noEmit` strict mode)
- Tailwind CSS v4
- Leaflet (bundled offline CSS & vector grid + optional OSM tiles)
- Express (`server.ts` + modular `serverApp.ts`) + `@google/genai` (server-side Gemini proxy)
- ESLint 10 (`eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `local-ts/no-explicit-any`)
- Vitest + jsdom + `@testing-library/react` + `axe-core` + `@vitest/coverage-v8`
- Native browser `<video>` and `<canvas>` APIs

## Setup & Commands

```bash
npm install
npm run dev            # Starts Express + Vite dev server on http://localhost:3000
npm run build          # Builds production frontend bundle into dist/
npm run start          # Serves production bundle via Express
npm run lint           # Runs ESLint (React Hooks, jsx-a11y, zero explicit any)
npm run typecheck      # Runs strict TypeScript check (tsc --noEmit)
npm test               # Runs Vitest unit, integration, server, and accessibility tests
npm run test:coverage  # Runs Vitest with v8 coverage report
```

Optional live Gemini analysis requires configuring `GEMINI_API_KEY` in the server environment (see `.env.example`). Never commit secrets.

## Measured Demonstration Metrics

- **Verified Five-Agent Pipeline Timings (Scenario A Demonstration Mode in Chromium)**:
  - Agent 1 (Image Interpretation): `1 ms`
  - Agent 2 (Damage Analysis): `1 ms`
  - Agent 3 (Spatial Reasoning & Georeferencing): `4 ms`
  - Agent 4 (Rescue Prioritisation): `1 ms`
  - Agent 5 (Emergency Response Planning): `1 ms`
- **Verified Automated Test & Coverage Run**:
  - `9` test files, `41` tests passing (unit, pipeline integration, Express HTTP security integration, media/canvas unit, and React Testing Library + `axe-core` WCAG checks).
  - Overall v8 coverage: `81.10%` statements / `82.07%` lines (core math/planning/export logic at `87%–100%`).

## Offline Demonstration Instructions

1. Start the app (`npm run dev`) with or without `GEMINI_API_KEY`.
2. Keep the header toggle in **Demo Mode** (default).
3. Switch between **Scenario A**, **Scenario B**, and **Scenario C** in the top bar or click **Run Intelligence Pipeline**; all imagery, maps, road graphs, pinhole projections, and resource allocations run 100% locally with zero external network requests.

## Georeferencing Assumptions

- Local East-North-Up (ENU) tangent frame with flat ground datum at `Z = 0` and camera at `(0, 0, altitudeAglMeters)`.
- Angles in degrees: `yawDeg` clockwise from True North, `pitchDeg` relative to horizon (`-90°` nadir), `rollDeg` around optical axis; rotation applied in order Roll → Pitch → Yaw.
- Upright detections anchor at bottom-center `[x + w/2, y + h]`; surface blockages anchor at box center.
- Near-horizon or upward rays (`ray_up >= -0.05`) and invalid camera/GNSS parameters are rejected rather than extrapolated.
- Synthetic benchmark accuracy evaluates projection math against independent synthetic reference checkpoints and does not substitute for field-calibrated photogrammetric surveys.

## Security Controls

- **Server-Side API Isolation & Headers (`serverApp.ts`)**: `GEMINI_API_KEY` isolated on the backend; iframe-compatible security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, without `X-Frame-Options`).
- **Rate Limiting & Timeouts**: Sliding-window IP rate limiter (`20` requests / `60 s` → `429` + `Retry-After`) and `30,000 ms` Gemini proxy timeout (`504`).
- **Payload & Prototype Defense**: Global JSON prototype-pollution guard rejecting `__proto__`, `constructor`, and `prototype`; server-side binary magic-byte inspection (`JPEG`, `PNG`, `WebP`); bounded record caps (`500`); finite numeric & coordinate checks; explicit user consent before external AI calls; and CSV formula-injection neutralization (including leading-whitespace triggers).

## Known Limitations

- Demonstration imagery is illustrative synthetic EO media, not live orbital downlinks; SAR and Hyperspectral layers are client-side canvas/metadata simulations without raw GeoTIFF/HDF5 parsing.
- UAV video playback uses bounded sampled-frame extraction rather than continuous real-time video tracking.
- Single-frame optical/UAV analysis cannot measure flood depth, subsurface utility damage, or interior structural column shear; all damage classifications require qualified human review.
- Digital Twin outputs represent a simplified parameter-sensitivity model rather than a physical hydrodynamic or seismic forecast.
