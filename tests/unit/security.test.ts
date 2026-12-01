import { describe, expect, it } from 'vitest';
import { ingestUploadedFile } from '../../src/services/ingestionService';
import {
  decodeBase64Prefix,
  escapeCsvCell,
  hasDangerousPrototypeKeys,
  isPlainObject,
  safeParseCsv,
  safeParseJson,
  sanitizePlainText,
  SECURITY_LIMITS,
  stripDangerousKeys,
  validateAiVisionResponse,
  validateBoundingBox,
  validateCameraIntrinsics,
  validateCoordinates,
  validateFileSignature,
  validateGnssPose,
  validateIsoTimestamp,
  validateUploadMetadata,
} from '../../src/validation/security';

function makeFakeFile(content: string, name: string, type: string): File {
  const bytes = new TextEncoder().encode(content);
  return {
    name,
    type,
    size: bytes.byteLength,
    text: async () => content,
    slice: (start = 0, end = bytes.byteLength) => ({
      arrayBuffer: async () => bytes.slice(start, end).buffer,
    }),
  } as unknown as File;
}

describe('Security and Input Validation', () => {
  it('rejects malformed JSON and dangerous prototype keys', () => {
    expect(safeParseJson('').ok).toBe(false);
    expect(safeParseJson('{"a": 1,').ok).toBe(false);
    expect(safeParseJson('{"__proto__": {"polluted": true}}').ok).toBe(false);
    expect(safeParseJson('{"nested": {"constructor": {"x": 1}}}').ok).toBe(false);
    expect(safeParseJson('{"a": 1}', 2).ok).toBe(false);

    const parsedProto = JSON.parse('{"__proto__": {"x": 1}}');
    expect(hasDangerousPrototypeKeys(parsedProto)).toBe(true);
    const cleaned = stripDangerousKeys(parsedProto) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(cleaned, '__proto__')).toBe(false);
    expect(isPlainObject({ a: 1 })).toBe(true);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject([])).toBe(false);
  });

  it('rejects malformed CSV payloads and parses valid quoted CSV', () => {
    expect(safeParseCsv('').ok).toBe(false);
    expect(safeParseCsv('col1,col2').ok).toBe(false);
    expect(safeParseCsv('col1,col2\n"unterminated,val').ok).toBe(false);
    expect(safeParseCsv('col1,col2\nonly_one_col').ok).toBe(false);
    expect(safeParseCsv('__proto__,col2\n1,2').ok).toBe(false);

    const okCsv = safeParseCsv('id,note\nD1,"hello ""world"", test"');
    expect(okCsv.ok).toBe(true);
    if (okCsv.ok) {
      expect(okCsv.rows[0].note).toBe('hello "world", test');
    }
  });

  it('neutralizes CSV formula injection including whitespace-prefixed formulas and strips control chars', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('  =SUM(A1:A2)')).toBe('"\'  =SUM(A1:A2)"');
    expect(escapeCsvCell(' +1+1')).toBe('"\' +1+1"');
    expect(escapeCsvCell('\t@evil')).toBe('"\'\t@evil"');
    expect(escapeCsvCell('safe_value')).toBe('safe_value');

    expect(sanitizePlainText('Hello\u0000<script>World\u007f', 50)).toBe('Hello scriptWorld');
  });

  it('enforces WGS84 latitude/longitude bounds, timestamps, intrinsics, pose, and bounding boxes', () => {
    expect(validateCoordinates(13.0, 80.2).valid).toBe(true);
    expect(validateCoordinates(95.0, 80.2).valid).toBe(false);
    expect(validateCoordinates(13.0, -185.0).valid).toBe(false);
    expect(validateCoordinates(Number.NaN, 80.2).valid).toBe(false);
    expect(validateCoordinates(13.0, Number.POSITIVE_INFINITY).valid).toBe(false);

    expect(validateIsoTimestamp('2026-11-30T08:42:00Z')).toBe(true);
    expect(validateIsoTimestamp('bad')).toBe(false);

    expect(
      validateCameraIntrinsics({
        focalLengthMm: 0,
        sensorWidthMm: 36,
        sensorHeightMm: 24,
        imageWidth: 1280,
        imageHeight: 720,
        principalPointX: 640,
        principalPointY: 360,
      }).valid
    ).toBe(false);

    expect(
      validateGnssPose({
        latitude: 13.0,
        longitude: 80.2,
        altitudeAglMeters: 150,
        yawDeg: 0,
        pitchDeg: -95,
        rollDeg: 0,
        timestamp: '2026-11-30T08:42:00Z',
      }).valid
    ).toBe(false);

    expect(validateBoundingBox([10, 10, -5, 20], 1280, 720).valid).toBe(false);
    expect(validateBoundingBox([10, 10, Number.NaN, 20], 1280, 720).valid).toBe(false);
    expect(validateBoundingBox([1300, 10, 20, 20], 1280, 720).valid).toBe(false);
  });

  it('rejects unsupported file types, oversized files, and verifies binary signatures via magic bytes', () => {
    expect(
      validateUploadMetadata({ name: 'payload.exe', size: 1024, type: 'application/x-msdownload' }).valid
    ).toBe(false);
    expect(
      validateUploadMetadata({
        name: 'huge.jpg',
        size: SECURITY_LIMITS.MAX_IMAGE_BYTES + 1,
        type: 'image/jpeg',
      }).valid
    ).toBe(false);
    expect(
      validateUploadMetadata({ name: 'clip.mp4', size: 1024, type: 'video/mp4' }).category
    ).toBe('video');
    expect(
      validateUploadMetadata({ name: 'pts.geojson', size: 512, type: 'application/geo+json' }).category
    ).toBe('geojson');

    const fakePng = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b]);
    expect(validateFileSignature(fakePng, 'image/png').valid).toBe(false);

    const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64');
    expect(validateFileSignature(decodeBase64Prefix(pngBase64), 'image/png').valid).toBe(true);

    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(validateFileSignature(jpgBytes, 'image/jpeg').valid).toBe(true);

    const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(validateFileSignature(webpBytes, 'image/webp').valid).toBe(true);
  });

  it('validates AI vision responses and ingests JSON, CSV, and GeoJSON safely', async () => {
    expect(validateAiVisionResponse(null, 1280, 720).ok).toBe(false);
    expect(validateAiVisionResponse({ detections: 'bad' }, 1280, 720).ok).toBe(false);

    const validAi = validateAiVisionResponse(
      {
        detections: [
          {
            detection_id: 'AI-1',
            object_class: 'building',
            bounding_box: [50, 50, 100, 100],
            confidence: 0.88,
            visual_evidence: 'Damaged roof <tag>',
            damage_severity: 'Major',
          },
          {
            detection_id: 'BAD-CLASS',
            object_class: 'alien',
            bounding_box: [10, 10, 20, 20],
          },
        ],
        commander_briefing: ['Line 1'],
        telemetry_caveats: ['Caveat 1'],
      },
      1280,
      720
    );
    expect(validAi.ok).toBe(true);
    if (validAi.ok) {
      expect(validAi.data.detections).toHaveLength(1);
      expect(validAi.data.detections[0].visual_evidence).toBe('Damaged roof tag');
    }

    // Ingestion service: gnssTelemetry + cameraOrientation aliases & null element guard
    const jsonFile = makeFakeFile(
      JSON.stringify({
        gnssTelemetry: {
          latitude: 13.0285,
          longitude: 80.2645,
          altitudeAglMeters: 180,
          timestamp: '2026-11-30T08:42:00Z',
        },
        cameraOrientation: { yawDeg: 0, pitchDeg: -90, rollDeg: 0 },
        detections: [
          null,
          {
            detection_id: 'J1',
            object_class: 'vehicle',
            bounding_box: [10, 10, 50, 40],
            confidence: 0.9,
          },
        ],
      }),
      'telemetry.json',
      'application/json'
    );
    const ingestedJson = await ingestUploadedFile(jsonFile);
    expect(ingestedJson.kind).toBe('telemetry-json');
    if (ingestedJson.kind === 'telemetry-json') {
      expect(ingestedJson.pose?.latitude).toBe(13.0285);
      expect(ingestedJson.detections).toHaveLength(1);
      expect(ingestedJson.warnings).toHaveLength(1);
    }

    const csvFile = makeFakeFile(
      'detection_id,object_class,x,y,width,height,confidence\nC1,person,10,10,20,30,0.8',
      'detections.csv',
      'text/csv'
    );
    const ingestedCsv = await ingestUploadedFile(csvFile);
    expect(ingestedCsv.kind).toBe('detections-csv');

    const gjFile = makeFakeFile(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [80.26, 13.02] },
            properties: { id: 'P1', label: 'Marker' },
          },
        ],
      }),
      'points.geojson',
      'application/geo+json'
    );
    const ingestedGj = await ingestUploadedFile(gjFile);
    expect(ingestedGj.kind).toBe('geojson');
    if (ingestedGj.kind === 'geojson') {
      expect(ingestedGj.points).toHaveLength(1);
    }

    const abortController = new AbortController();
    abortController.abort();
    await expect(ingestUploadedFile(csvFile, { signal: abortController.signal })).rejects.toThrow();
  });
});
