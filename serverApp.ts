import express, { type Express, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { SERVER_SECURITY_CONFIG } from './src/config/constants';
import { logEvent } from './src/utils/logger';
import {
  decodeBase64Prefix,
  hasDangerousPrototypeKeys,
  isFiniteNumber,
  sanitizePlainText,
  stripDangerousKeys,
  validateAiVisionResponse,
  validateFileSignature,
} from './src/validation/security';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_MODALITIES = new Set(['Optical', 'SAR', 'Hyperspectral', 'UAV']);

export interface VisionAiClient {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<{ text?: string | null }>;
  };
}

export interface ServerAppOptions {
  aiClientFactory?: (apiKey: string) => VisionAiClient;
  geminiTimeoutMs?: number;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
  getApiKey?: () => string | undefined;
}

class RequestTimeoutError extends Error {
  constructor(message = 'External AI vision request timed out.') {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export function validateServerEnvironment(): {
  geminiConfigured: boolean;
  warnings: string[];
} {
  const key = process.env.GEMINI_API_KEY;
  const geminiConfigured = Boolean(key && key.trim().length > 0);
  const warnings: string[] = [];
  if (!geminiConfigured) {
    warnings.push('GEMINI_API_KEY is not configured; Live Analysis Mode will return HTTP 503 while Demonstration Mode runs offline.');
  }
  return { geminiConfigured, warnings };
}

function defaultAiClientFactory(apiKey: string): VisionAiClient {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as VisionAiClient;
}

function getSafeClientErrorMessage(err: unknown): string {
  if (err instanceof RequestTimeoutError) {
    return err.message;
  }
  return 'Unexpected server error during Gemini vision analysis.';
}

export function createServerApp(options: ServerAppOptions = {}): Express {
  const app = express();
  const aiClientFactory = options.aiClientFactory ?? defaultAiClientFactory;
  const geminiTimeoutMs = options.geminiTimeoutMs ?? SERVER_SECURITY_CONFIG.GEMINI_TIMEOUT_MS;
  const rateLimitMax = options.rateLimitMaxRequests ?? SERVER_SECURITY_CONFIG.RATE_LIMIT_MAX_REQUESTS;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? SERVER_SECURITY_CONFIG.RATE_LIMIT_WINDOW_MS;
  const getApiKey = options.getApiKey ?? (() => process.env.GEMINI_API_KEY);

  // Sliding-window rate limit buckets keyed by normalized IP
  const requestBuckets = new Map<string, number[]>();

  // Security headers compatible with AI Studio iframe embedding
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  // Reject prototype pollution keys in request bodies globally
  app.use((req, res, next) => {
    if (req.body && hasDangerousPrototypeKeys(req.body)) {
      res.status(400).json({ error: 'Rejected payload containing disallowed prototype keys.' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const key = getApiKey();
    res.json({
      status: 'ok',
      service: 'TerraSentinel AI',
      geminiConfigured: Boolean(key && key.trim().length > 0),
    });
  });

  app.post('/api/analyze/vision', async (req: Request, res: Response) => {
    // Sliding-window per-IP rate limiting
    const now = Date.now();
    const clientIp = sanitizePlainText(req.ip || req.socket?.remoteAddress || 'unknown', 64) || 'unknown';
    const existing = requestBuckets.get(clientIp) ?? [];
    const recent = existing.filter((ts) => now - ts < rateLimitWindowMs);
    if (recent.length >= rateLimitMax) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((rateLimitWindowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded for live vision requests. Retry after ${retryAfterSec}s.`,
      });
      return;
    }
    recent.push(now);
    requestBuckets.set(clientIp, recent);
    // Bound bucket map growth
    if (requestBuckets.size > 1000) {
      const oldestKey = requestBuckets.keys().next().value;
      if (oldestKey) requestBuckets.delete(oldestKey);
    }

    try {
      const body = stripDangerousKeys(req.body ?? {}) as Record<string, unknown>;

      if (body.userConsent !== true) {
        res.status(403).json({
          error: 'External AI processing requires explicit user consent before transmission.',
        });
        return;
      }

      const apiKey = getApiKey();
      if (!apiKey || apiKey.trim().length === 0) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Live Gemini analysis cannot proceed; switch to Demonstration Mode or configure server secrets.',
        });
        return;
      }

      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
      const imageWidth = body.imageWidth;
      const imageHeight = body.imageHeight;
      const sensorModality =
        typeof body.sensorModality === 'string' && ALLOWED_MODALITIES.has(body.sensorModality)
          ? body.sensorModality
          : 'Optical';
      const scenarioName = sanitizePlainText(body.scenarioName || 'Uploaded Observation', 120);

      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.' });
        return;
      }
      if (!imageBase64 || imageBase64.length > SERVER_SECURITY_CONFIG.MAX_BASE64_LENGTH) {
        res.status(400).json({ error: 'Image payload missing or exceeds 10 MB limit.' });
        return;
      }
      if (
        !isFiniteNumber(imageWidth) ||
        !isFiniteNumber(imageHeight) ||
        imageWidth <= 0 ||
        imageHeight <= 0 ||
        imageWidth > SERVER_SECURITY_CONFIG.MAX_IMAGE_DIMENSION_PX ||
        imageHeight > SERVER_SECURITY_CONFIG.MAX_IMAGE_DIMENSION_PX
      ) {
        res.status(400).json({ error: 'Invalid image dimensions supplied.' });
        return;
      }

      // Server-side binary magic-byte inspection
      const headerBytes = decodeBase64Prefix(imageBase64, 16);
      const sigCheck = validateFileSignature(headerBytes, mimeType);
      if (!sigCheck.valid) {
        res.status(400).json({
          error: sigCheck.reason || 'Uploaded image payload failed binary signature verification.',
        });
        return;
      }

      const ai = aiClientFactory(apiKey);

      const systemInstruction = [
        'You are Agent 1 (Image Interpretation) and preliminary visual observation analyst for TerraSentinel AI.',
        `Sensor modality: ${sensorModality}. Image dimensions: ${Math.round(imageWidth)}x${Math.round(imageHeight)} pixels. Context: ${scenarioName}.`,
        'Return ONLY structured JSON matching the response schema.',
        'Identify clearly visible objects strictly from classes: person, vehicle, building, road_blockage.',
        'Pixel bounding boxes [x, y, width, height] must stay within the image width and height.',
        'Do NOT invent detections that are not visually present.',
        'Do NOT infer person identity, medical condition, or survival status.',
        'Do NOT invent geographic coordinates or claim structural engineering certification.',
        'Use null for confidence when uncertain, and explicitly state uncertainty_indicators.',
      ].join(' ');

      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new RequestTimeoutError(`Gemini vision request exceeded ${geminiTimeoutMs} ms timeout.`));
        }, geminiTimeoutMs);
      });

      const response = await Promise.race([
        ai.models.generateContent({
          model: SERVER_SECURITY_CONFIG.GEMINI_MODEL_ID,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: `Analyze this ${sensorModality} disaster observation frame (${Math.round(imageWidth)}x${Math.round(imageHeight)} px) and return visible detections, preliminary visual damage severity, commander briefing bullets, and telemetry caveats.`,
              },
            ],
          },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      detection_id: { type: Type.STRING },
                      object_class: {
                        type: Type.STRING,
                        enum: ['person', 'vehicle', 'building', 'road_blockage'],
                      },
                      bounding_box: {
                        type: Type.ARRAY,
                        items: { type: Type.NUMBER },
                      },
                      confidence: { type: Type.NUMBER, nullable: true },
                      visual_evidence: { type: Type.STRING },
                      uncertainty_indicators: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      damage_severity: {
                        type: Type.STRING,
                        enum: ['Intact', 'Minor', 'Major', 'Destroyed', 'Unknown'],
                      },
                      observable_changes: { type: Type.STRING },
                      requires_human_review: { type: Type.BOOLEAN },
                    },
                    required: [
                      'detection_id',
                      'object_class',
                      'bounding_box',
                      'visual_evidence',
                      'damage_severity',
                    ],
                  },
                },
                commander_briefing: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                telemetry_caveats: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['detections', 'commander_briefing', 'telemetry_caveats'],
            },
          },
        }),
        timeoutPromise,
      ]).finally(() => {
        if (timeoutHandle !== undefined) {
          clearTimeout(timeoutHandle);
        }
      });

      const rawText = response.text?.trim() ?? '';
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Gemini returned malformed JSON that failed schema parsing.' });
        return;
      }

      const validated = validateAiVisionResponse(parsedJson, imageWidth, imageHeight);
      if (!validated.ok) {
        res.status(502).json({ error: `AI output validation failed: ${validated.error}` });
        return;
      }

      res.json(validated.data);
    } catch (err) {
      if (err instanceof RequestTimeoutError) {
        logEvent('warn', 'server', 'Gemini vision request timed out.');
        res.status(504).json({ error: err.message });
        return;
      }
      logEvent('error', 'server', 'Vision analysis endpoint failed safely.', {
        errorType: err instanceof Error ? err.name : 'UnknownError',
      });
      res.status(500).json({ error: getSafeClientErrorMessage(err) });
    }
  });

  return app;
}
