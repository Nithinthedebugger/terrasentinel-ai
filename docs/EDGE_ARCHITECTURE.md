# TerraSentinel AI — Efficiency & Future Edge Deployment Architecture

## 1. Implemented Efficiency Optimizations (Current Web Application)

- **Memoized Pinhole Georeferencing (`src/georeferencing/pinhole.ts`)**: Projection results are cached by quantized pixel + intrinsic + GNSS pose key to prevent redundant matrix rotations across UI renders.
- **Single-Flight Orchestration & Cancellation (`src/agents/orchestrator.ts`)**: Prevents duplicate simultaneous pipeline executions and propagates `AbortController` cancellation cleanly across all five stages.
- **Bounded Client-Side Media Processing (`src/vision/videoProcessor.ts`)**: Uploaded images are downscaled via HTML5 `<canvas>` to configurable bounds (`640px` / `960px` / `1280px`), UAV videos are sampled at configurable intervals (default `1.5s`, max `5–12` frames), and `URL.revokeObjectURL` is called deterministically in `finally` blocks.
- **Offline Vector GIS (`src/components/LeafletMapPanel.tsx`)**: Renders scenario roads, zones, facilities, and detections over a zero-network local grid layer; online OSM tiles remain opt-in.

## 2. Future Edge Deployment Architecture (Roadmap — Not Active in Browser Prototype)

For field deployment on disconnected UAV ground stations or onboard companion computers (**NVIDIA Jetson** Orin Nano / NX):

1. **Compact Vision Models & ONNX Export**: Train or distill lightweight detectors (e.g., YOLOv8-nano / RT-DETR-tiny) on disaster classes (`person`, `vehicle`, `building`, `road_blockage`) and export static graphs to **ONNX**.
2. **TensorRT Optimization**: Compile ONNX models into hardware-tuned **TensorRT** execution engines on Jetson targets.
3. **Precision Quantisation**:
   - **FP16 inference** for high-recall aerial imagery with minimal accuracy degradation.
   - **INT8 quantisation** calibrated on representative disaster frames (optical + thermal/UAV) to meet tight 10–15W UAV power envelopes.
4. **Adaptive Frame Sampling & Offline Inference**: Sample nadir/oblique video streams at 1–2 Hz based on GNSS ground-speed overlap, execute **offline inference** onboard, and run the deterministic TypeScript/C++ pinhole projection + Dijkstra routing locally so only compact GeoJSON alerts transmit over low-bandwidth tactical links.
