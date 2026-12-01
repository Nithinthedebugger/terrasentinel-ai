import { VIDEO_SAMPLING_DEFAULTS } from '../config/constants';

export interface SampledVideoFrame {
  frameIndex: number;
  timestampSec: number;
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
}

export interface VideoSamplingResult {
  frames: SampledVideoFrame[];
  processingDurationMs: number;
}

export interface ResizedImageResult {
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  processingDurationMs: number;
}

export async function resizeImageFile(
  file: File,
  maxDimension = 1280
): Promise<ResizedImageResult> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode uploaded image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas context unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType: ResizedImageResult['mimeType'] =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';

    const dataUrl = canvas.toDataURL(mimeType, 0.88);
    const base64 = dataUrl.split(',')[1] ?? '';
    const processingDurationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
    );

    return { dataUrl, base64, width, height, mimeType, processingDurationMs };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function sampleUavVideoFrames(
  file: File,
  options: {
    sampleIntervalSec?: number;
    maxFrames?: number;
    maxDimension?: number;
    signal?: AbortSignal;
  } = {}
): Promise<VideoSamplingResult> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (options.signal?.aborted) {
    throw new DOMException('UAV video frame extraction cancelled.', 'AbortError');
  }

  const intervalSec = Math.max(
    VIDEO_SAMPLING_DEFAULTS.MIN_INTERVAL_SEC,
    options.sampleIntervalSec ?? VIDEO_SAMPLING_DEFAULTS.DEFAULT_INTERVAL_SEC
  );
  const maxFrames = Math.min(
    VIDEO_SAMPLING_DEFAULTS.MAX_FRAMES_CAP,
    Math.max(VIDEO_SAMPLING_DEFAULTS.MIN_FRAMES, options.maxFrames ?? VIDEO_SAMPLING_DEFAULTS.DEFAULT_MAX_FRAMES)
  );
  const maxDim = Math.min(
    VIDEO_SAMPLING_DEFAULTS.MAX_DIMENSION_PX,
    Math.max(VIDEO_SAMPLING_DEFAULTS.MIN_DIMENSION_PX, options.maxDimension ?? VIDEO_SAMPLING_DEFAULTS.DEFAULT_DIMENSION_PX)
  );

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(new DOMException('UAV video frame extraction cancelled.', 'AbortError'));
      options.signal?.addEventListener('abort', onAbort, { once: true });
      video.onloadedmetadata = () => {
        options.signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      video.onerror = () => {
        options.signal?.removeEventListener('abort', onAbort);
        reject(new Error('Unsupported or corrupted UAV video file.'));
      };
      video.src = objectUrl;
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 640, video.videoHeight || 360));
    const width = Math.max(1, Math.round((video.videoWidth || 640) * scale));
    const height = Math.max(1, Math.round((video.videoHeight || 360) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable for video frame sampling.');
    }

    const frames: SampledVideoFrame[] = [];
    for (let i = 0; i < maxFrames; i++) {
      if (options.signal?.aborted) {
        throw new DOMException('UAV video frame extraction cancelled.', 'AbortError');
      }
      const targetTime = Math.min(duration - 0.05, i * intervalSec);
      if (targetTime < 0) break;

      await new Promise<void>((resolve, reject) => {
        const onSeeked = () => {
          video.removeEventListener('error', onErr);
          options.signal?.removeEventListener('abort', onAbort);
          resolve();
        };
        const onErr = () => {
          video.removeEventListener('seeked', onSeeked);
          options.signal?.removeEventListener('abort', onAbort);
          reject(new Error('Video seek failed during frame sampling.'));
        };
        const onAbort = () => {
          video.removeEventListener('seeked', onSeeked);
          video.removeEventListener('error', onErr);
          reject(new DOMException('UAV video frame extraction cancelled.', 'AbortError'));
        };
        video.addEventListener('seeked', onSeeked, { once: true });
        video.addEventListener('error', onErr, { once: true });
        options.signal?.addEventListener('abort', onAbort, { once: true });
        video.currentTime = targetTime;
      });

      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const base64 = dataUrl.split(',')[1] ?? '';
      frames.push({
        frameIndex: i,
        timestampSec: Number(targetTime.toFixed(2)),
        dataUrl,
        base64,
        width,
        height,
      });

      if ((i + 1) * intervalSec >= duration) break;
    }

    const processingDurationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start)
    );
    return { frames, processingDurationMs };
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Generates deterministic synthetic SAR / Hyperspectral / Pre-disaster visual renderings
 * on an HTML canvas from a loaded optical image for offline multi-sensor inspection.
 */
export function renderSensorModalityToCanvas(
  sourceImg: HTMLImageElement,
  canvas: HTMLCanvasElement,
  mode: 'pre-disaster' | 'SAR' | 'Hyperspectral'
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.drawImage(sourceImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (mode === 'SAR') {
      // Synthetic C-band backscatter contrast with subtle deterministic speckle
      const pxIdx = i >> 2;
      const speckle = (((pxIdx * 1103515245 + 12345) >> 16) & 31) - 15;
      const waterDarken = r > b && g > b * 0.9 && lum < 145 ? 0.42 : 1.15;
      const val = Math.max(0, Math.min(255, lum * waterDarken + speckle));
      data[i] = val * 0.85;
      data[i + 1] = val;
      data[i + 2] = Math.min(255, val * 1.05);
    } else if (mode === 'Hyperspectral') {
      // False-color VNIR/SWIR moisture-stress composite
      const moistureScore = Math.max(0, Math.min(1, (g + r * 0.3 - b * 0.5) / 255));
      data[i] = Math.round(30 + (1 - moistureScore) * 210);
      data[i + 1] = Math.round(60 + moistureScore * 165);
      data[i + 2] = Math.round(140 + moistureScore * 115);
    } else {
      // Pre-disaster reference simulation: clear dry tone & vegetation boost
      data[i] = Math.min(255, Math.round(lum * 0.92 + 12));
      data[i + 1] = Math.min(255, Math.round(g * 1.08 + 14));
      data[i + 2] = Math.min(255, Math.round(b * 0.9 + 8));
    }
  }
  ctx.putImageData(imgData, 0, 0);
}
