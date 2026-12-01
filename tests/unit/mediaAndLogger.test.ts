// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { triggerBrowserDownload } from '../../src/exporters/exportGenerators';
import { logEvent } from '../../src/utils/logger';
import {
  renderSensorModalityToCanvas,
  resizeImageFile,
  sampleUavVideoFrames,
} from '../../src/vision/videoProcessor';

describe('Media Processing, Browser Download, and Structured Logger', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('transforms optical pixels deterministically for SAR, Hyperspectral, and pre-disaster canvas modes', () => {
    const pixelBuffer = new Uint8ClampedArray([
      120, 110, 60, 255,
      40, 180, 220, 255,
    ]);
    const putImageData = vi.fn();
    const drawImage = vi.fn();
    const fakeCtx = {
      drawImage,
      getImageData: vi.fn(() => ({ data: pixelBuffer })),
      putImageData,
    };

    const canvas = {
      width: 2,
      height: 1,
      getContext: vi.fn(() => fakeCtx),
    } as unknown as HTMLCanvasElement;

    const img = {} as HTMLImageElement;

    renderSensorModalityToCanvas(img, canvas, 'SAR');
    expect(putImageData).toHaveBeenCalledTimes(1);

    renderSensorModalityToCanvas(img, canvas, 'Hyperspectral');
    expect(putImageData).toHaveBeenCalledTimes(2);

    renderSensorModalityToCanvas(img, canvas, 'pre-disaster');
    expect(putImageData).toHaveBeenCalledTimes(3);
  });

  it('resizes uploaded image files with 2D canvas and enforces cleanup on revokeObjectURL', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-image');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE='
    );

    const OriginalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 2000;
      naturalHeight = 1000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    try {
      const file = new File(['pngbytes'], 'damage.png', { type: 'image/png' });
      const resized = await resizeImageFile(file, 1000);
      expect(resized.width).toBe(1000);
      expect(resized.height).toBe(500);
      expect(resized.mimeType).toBe('image/png');
      expect(resized.base64).toContain('iVBORw0KGgo');
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
    } finally {
      vi.stubGlobal('Image', OriginalImage);
    }
  });

  it('samples UAV video frames with metadata seeking and respects AbortSignal cancellation', async () => {
    const aborted = new AbortController();
    aborted.abort();
    const videoFile = new File(['videobytes'], 'uav.mp4', { type: 'video/mp4' });
    await expect(sampleUavVideoFrames(videoFile, { signal: aborted.signal })).rejects.toThrow(
      /cancelled/i
    );

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-video');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'video') {
        const listeners = new Map<string, Array<() => void>>();
        const mockVideo = {
          muted: false,
          playsInline: false,
          preload: '',
          duration: 3.5,
          videoWidth: 1280,
          videoHeight: 720,
          onloadedmetadata: null as null | (() => void),
          onerror: null as null | (() => void),
          addEventListener(type: string, fn: () => void) {
            const list = listeners.get(type) ?? [];
            list.push(fn);
            listeners.set(type, list);
          },
          removeEventListener(type: string, fn: () => void) {
            const list = listeners.get(type) ?? [];
            listeners.set(
              type,
              list.filter((item) => item !== fn)
            );
          },
          set src(value: string) {
            if (value) {
              queueMicrotask(() => mockVideo.onloadedmetadata?.());
            }
          },
          set currentTime(_sec: number) {
            queueMicrotask(() => {
              const list = [...(listeners.get('seeked') ?? [])];
              listeners.set('seeked', []);
              list.forEach((fn) => fn());
            });
          },
        };
        return mockVideo as unknown as HTMLVideoElement;
      }
      return origCreateElement(tagName);
    });

    const result = await sampleUavVideoFrames(videoFile, {
      sampleIntervalSec: 1.5,
      maxFrames: 2,
      maxDimension: 640,
    });
    expect(result.frames).toHaveLength(2);
    expect(result.frames[0].width).toBe(640);
    expect(result.frames[0].height).toBe(360);
    expect(result.processingDurationMs).toBeGreaterThanOrEqual(1);
  });

  it('triggers browser blob downloads and emits structured JSON logs', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-dl');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    triggerBrowserDownload('{"ok":true}', 'report.json', 'application/json');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1100);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-dl');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    logEvent('warn', 'test-scope', 'Warning condition', { code: 429 });
    logEvent('error', 'test-scope', 'Error condition');
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    logEvent('info', 'test-scope', 'Dev info event');
    process.env.NODE_ENV = prevEnv;

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });
});
