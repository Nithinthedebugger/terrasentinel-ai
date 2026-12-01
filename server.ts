import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import {
  hasDangerousPrototypeKeys,
  isFiniteNumber,
  sanitizePlainText,
  stripDangerousKeys,
  validateAiVisionResponse,
} from './src/validation/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_MODALITIES = new Set(['Optical', 'SAR', 'Hyperspectral', 'UAV']);
const MAX_BASE64_LENGTH = 14 * 1024 * 1024; // ~10MB binary image

const app = express();
app.use(express.json({ limit: '15mb' }));

// Reject prototype pollution keys in request bodies globally
app.use((req, res, next) => {
  if (req.body && hasDangerousPrototypeKeys(req.body)) {
    res.status(400).json({ error: 'Rejected payload containing disallowed prototype keys.' });
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'TerraSentinel AI',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
  });
});

app.post('/api/analyze/vision', async (req, res) => {
  try {
    const body = stripDangerousKeys(req.body ?? {}) as Record<string, unknown>;

    if (body.userConsent !== true) {
      res.status(403).json({
        error: 'External AI processing requires explicit user consent before transmission.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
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
    if (!imageBase64 || imageBase64.length > MAX_BASE64_LENGTH) {
      res.status(400).json({ error: 'Image payload missing or exceeds 10 MB limit.' });
      return;
    }
    if (
      !isFiniteNumber(imageWidth) ||
      !isFiniteNumber(imageHeight) ||
      imageWidth <= 0 ||
      imageHeight <= 0 ||
      imageWidth > 16384 ||
      imageHeight > 16384
    ) {
      res.status(400).json({ error: 'Invalid image dimensions supplied.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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
    const message = err instanceof Error ? err.message : 'Unexpected server error during Gemini vision analysis.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TerraSentinel AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
