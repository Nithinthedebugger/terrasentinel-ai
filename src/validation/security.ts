import type { BoundingBox, CameraIntrinsics, GnssPose, ObjectClass, DamageSeverity } from '../types/domain';

export const SECURITY_LIMITS = {
  MAX_IMAGE_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_VIDEO_BYTES: 50 * 1024 * 1024, // 50 MB
  MAX_DATA_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_RECORDS: 500,
  MAX_CSV_COLUMNS: 40,
} as const;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasDangerousPrototypeKeys(value: unknown, depth = 0): boolean {
  if (depth > 30 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousPrototypeKeys(item, depth + 1));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    if (hasDangerousPrototypeKeys(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export function stripDangerousKeys<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = Object.create(null);
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!DANGEROUS_KEYS.has(key)) {
      clean[key] = stripDangerousKeys(input[key]);
    }
  }
  return { ...clean } as T;
}

export function safeParseJson<T = unknown>(
  rawText: string,
  maxBytes: number = SECURITY_LIMITS.MAX_DATA_BYTES
): { ok: true; data: T } | { ok: false; error: string } {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'JSON payload is empty.' };
  }
  if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
    return { ok: false, error: `JSON payload exceeds maximum size limit of ${maxBytes} bytes.` };
  }

  // Quick structural check for literal dangerous keys before/after parse
  if (/"(__proto__|constructor|prototype)"\s*:/.test(rawText)) {
    return { ok: false, error: 'Rejected JSON containing disallowed prototype property keys.' };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (hasDangerousPrototypeKeys(parsed)) {
      return { ok: false, error: 'Rejected JSON containing disallowed prototype keys.' };
    }
    return { ok: true, data: stripDangerousKeys(parsed) as T };
  } catch (err) {
    return {
      ok: false,
      error: `Malformed JSON: ${err instanceof Error ? err.message : 'Unable to parse syntax.'}`,
    };
  }
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateCoordinates(lat: unknown, lon: unknown): { valid: boolean; error?: string } {
  if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) {
    return { valid: false, error: 'Latitude and longitude must be finite numbers.' };
  }
  if (lat < -90 || lat > 90) {
    return { valid: false, error: `Latitude ${lat} out of WGS84 bounds [-90, 90].` };
  }
  if (lon < -180 || lon > 180) {
    return { valid: false, error: `Longitude ${lon} out of WGS84 bounds [-180, 180].` };
  }
  return { valid: true };
}

export function validateIsoTimestamp(ts: unknown): boolean {
  if (typeof ts !== 'string' || ts.trim().length < 8 || ts.length > 64) {
    return false;
  }
  const ms = Date.parse(ts);
  return Number.isFinite(ms);
}

export function validateCameraIntrinsics(
  intrinsics: Partial<CameraIntrinsics> | null | undefined
): { valid: boolean; error?: string } {
  if (!intrinsics || typeof intrinsics !== 'object') {
    return { valid: false, error: 'Camera intrinsics object is missing.' };
  }
  const {
    focalLengthMm,
    sensorWidthMm,
    sensorHeightMm,
    imageWidth,
    imageHeight,
    principalPointX,
    principalPointY,
  } = intrinsics;

  if (
    !isFiniteNumber(focalLengthMm) ||
    !isFiniteNumber(sensorWidthMm) ||
    !isFiniteNumber(sensorHeightMm) ||
    !isFiniteNumber(imageWidth) ||
    !isFiniteNumber(imageHeight) ||
    !isFiniteNumber(principalPointX) ||
    !isFiniteNumber(principalPointY)
  ) {
    return { valid: false, error: 'Camera intrinsics contain non-finite or missing values.' };
  }
  if (focalLengthMm <= 0 || sensorWidthMm <= 0 || sensorHeightMm <= 0) {
    return { valid: false, error: 'Focal length and sensor dimensions must be strictly positive.' };
  }
  if (imageWidth <= 0 || imageHeight <= 0 || imageWidth > 32768 || imageHeight > 32768) {
    return { valid: false, error: 'Image dimensions must be within (0, 32768] pixels.' };
  }
  if (
    principalPointX < 0 ||
    principalPointX > imageWidth ||
    principalPointY < 0 ||
    principalPointY > imageHeight
  ) {
    return { valid: false, error: 'Principal point falls outside image sensor bounds.' };
  }
  return { valid: true };
}

export function validateGnssPose(pose: Partial<GnssPose> | null | undefined): { valid: boolean; error?: string } {
  if (!pose || typeof pose !== 'object') {
    return { valid: false, error: 'GNSS pose is missing.' };
  }
  const coordCheck = validateCoordinates(pose.latitude, pose.longitude);
  if (!coordCheck.valid) {
    return coordCheck;
  }
  if (
    !isFiniteNumber(pose.altitudeAglMeters) ||
    pose.altitudeAglMeters <= 0 ||
    pose.altitudeAglMeters > 1_000_000
  ) {
    return { valid: false, error: 'Altitude AGL must be a finite positive number (<= 1,000,000 m).' };
  }
  if (!isFiniteNumber(pose.yawDeg) || !isFiniteNumber(pose.pitchDeg) || !isFiniteNumber(pose.rollDeg)) {
    return { valid: false, error: 'Camera orientation angles (yaw, pitch, roll) must be finite numbers.' };
  }
  if (pose.pitchDeg < -90 || pose.pitchDeg > 90) {
    return { valid: false, error: 'Camera pitch must be within [-90, 90] degrees.' };
  }
  return { valid: true };
}

export function validateBoundingBox(
  bbox: unknown,
  imageWidth: number,
  imageHeight: number
): { valid: boolean; clamped?: BoundingBox; error?: string } {
  if (!Array.isArray(bbox) || bbox.length !== 4) {
    return { valid: false, error: 'Bounding box must be a 4-element array [x, y, width, height].' };
  }
  const [x, y, w, h] = bbox;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(w) || !isFiniteNumber(h)) {
    return { valid: false, error: 'Bounding box contains non-finite coordinates.' };
  }
  if (w <= 0 || h <= 0) {
    return { valid: false, error: 'Bounding box width and height must be positive.' };
  }
  if (x >= imageWidth || y >= imageHeight || x + w <= 0 || y + h <= 0) {
    return { valid: false, error: 'Bounding box lies completely outside image dimensions.' };
  }
  const clampedX = Math.max(0, Math.min(x, imageWidth - 1));
  const clampedY = Math.max(0, Math.min(y, imageHeight - 1));
  const clampedW = Math.max(1, Math.min(w, imageWidth - clampedX));
  const clampedH = Math.max(1, Math.min(h, imageHeight - clampedY));
  return { valid: true, clamped: [clampedX, clampedY, clampedW, clampedH] };
}

export interface CsvParseResult {
  ok: true;
  headers: string[];
  rows: Record<string, string>[];
}

export function safeParseCsv(
  rawCsv: string,
  maxBytes: number = SECURITY_LIMITS.MAX_DATA_BYTES
): CsvParseResult | { ok: false; error: string } {
  if (typeof rawCsv !== 'string' || rawCsv.trim().length === 0) {
    return { ok: false, error: 'CSV content is empty.' };
  }
  if (new TextEncoder().encode(rawCsv).byteLength > maxBytes) {
    return { ok: false, error: `CSV exceeds maximum file size limit of ${maxBytes} bytes.` };
  }

  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < rawCsv.length; i++) {
    const ch = rawCsv[i];
    if (ch === '"') {
      if (inQuotes && rawCsv[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      current += ch;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && rawCsv[i + 1] === '\n') {
        i++;
      }
      if (current.trim().length > 0) {
        lines.push(current);
      }
      current = '';
    } else {
      current += ch;
    }
  }
  if (inQuotes) {
    return { ok: false, error: 'Malformed CSV: unclosed quoted field.' };
  }
  if (current.trim().length > 0) {
    lines.push(current);
  }

  if (lines.length < 2) {
    return { ok: false, error: 'CSV must include a header row and at least one data row.' };
  }
  if (lines.length - 1 > SECURITY_LIMITS.MAX_RECORDS) {
    return { ok: false, error: `CSV exceeds maximum allowed ${SECURITY_LIMITS.MAX_RECORDS} records.` };
  }

  const parseCsvLine = (line: string): string[] | null => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === ',' && !quoted) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    if (quoted) return null;
    cells.push(cell.trim());
    return cells;
  };

  const headers = parseCsvLine(lines[0]);
  if (!headers || headers.length === 0 || headers.length > SECURITY_LIMITS.MAX_CSV_COLUMNS) {
    return { ok: false, error: 'Malformed CSV header row.' };
  }
  for (const h of headers) {
    if (DANGEROUS_KEYS.has(h) || h.length === 0) {
      return { ok: false, error: `Disallowed or empty CSV column header: "${h}".` };
    }
  }

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const values = parseCsvLine(lines[r]);
    if (!values || values.length !== headers.length) {
      return {
        ok: false,
        error: `Malformed CSV at row ${r + 1}: expected ${headers.length} columns, found ${values ? values.length : 'unterminated quote'}.`,
      };
    }
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = values[c];
    }
    rows.push(rowObj);
  }

  return { ok: true, headers, rows };
}

export function validateFileSignature(
  bytes: Uint8Array,
  expectedMime: string
): { valid: boolean; reason?: string } {
  if (bytes.length < 12) {
    return { valid: false, reason: 'File too small to verify binary signature.' };
  }
  if (expectedMime === 'image/jpeg') {
    const ok = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return ok ? { valid: true } : { valid: false, reason: 'Invalid JPEG signature bytes.' };
  }
  if (expectedMime === 'image/png') {
    const ok =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    return ok ? { valid: true } : { valid: false, reason: 'Invalid PNG signature bytes.' };
  }
  if (expectedMime === 'image/webp') {
    const riff =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    return riff && webp ? { valid: true } : { valid: false, reason: 'Invalid WebP RIFF signature.' };
  }
  return { valid: false, reason: `Unsupported binary image signature for type ${expectedMime}.` };
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

export function validateUploadMetadata(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; category?: 'image' | 'video' | 'json' | 'csv' | 'geojson'; error?: string } {
  const lowerName = file.name.toLowerCase();

  if (ALLOWED_IMAGE_MIME.has(file.type) || /\.(jpe?g|png|webp)$/.test(lowerName)) {
    if (!ALLOWED_IMAGE_MIME.has(file.type) && file.type !== '') {
      return { valid: false, error: `Unsupported image MIME type: ${file.type}` };
    }
    if (file.size <= 0 || file.size > SECURITY_LIMITS.MAX_IMAGE_BYTES) {
      return { valid: false, error: 'Image size must be between 1 byte and 10 MB.' };
    }
    return { valid: true, category: 'image' };
  }

  if (ALLOWED_VIDEO_MIME.has(file.type) || /\.(mp4|webm|mov)$/.test(lowerName)) {
    if (file.size <= 0 || file.size > SECURITY_LIMITS.MAX_VIDEO_BYTES) {
      return { valid: false, error: 'Video size must be between 1 byte and 50 MB.' };
    }
    return { valid: true, category: 'video' };
  }

  if (lowerName.endsWith('.geojson') || file.type === 'application/geo+json') {
    if (file.size <= 0 || file.size > SECURITY_LIMITS.MAX_DATA_BYTES) {
      return { valid: false, error: 'GeoJSON size must be between 1 byte and 2 MB.' };
    }
    return { valid: true, category: 'geojson' };
  }

  if (lowerName.endsWith('.json') || file.type === 'application/json') {
    if (file.size <= 0 || file.size > SECURITY_LIMITS.MAX_DATA_BYTES) {
      return { valid: false, error: 'JSON telemetry size must be between 1 byte and 2 MB.' };
    }
    return { valid: true, category: 'json' };
  }

  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    if (file.size <= 0 || file.size > SECURITY_LIMITS.MAX_DATA_BYTES) {
      return { valid: false, error: 'CSV size must be between 1 byte and 2 MB.' };
    }
    return { valid: true, category: 'csv' };
  }

  return {
    valid: false,
    error: `Unsupported file type "${file.name}". Allowed: JPEG, PNG, WebP, MP4/WebM, JSON, CSV, GeoJSON.`,
  };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function decodeBase64Prefix(base64: string, maxBytes = 16): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  const prefixChars = Math.min(clean.length, Math.ceil((maxBytes * 4) / 3) + 4);
  const chunk = clean.slice(0, prefixChars);
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(chunk, 'base64');
    return new Uint8Array(buf.subarray(0, maxBytes));
  }
  const binary = globalThis.atob(chunk);
  const len = Math.min(binary.length, maxBytes);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function sanitizePlainText(input: unknown, maxLength = 400): string {
  if (typeof input !== 'string') {
    return '';
  }
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code < 32 || code === 127) {
      out += ' ';
    } else if (input[i] !== '<' && input[i] !== '>') {
      out += input[i];
    }
  }
  return out.trim().slice(0, maxLength);
}

/**
 * Prevents spreadsheet formula injection (CSV injection) including leading-whitespace bypasses
 * and applies RFC 4180 escaping.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsFormulaNeutralization = /^(?:\s*[=+\-@]|[\t\r])/.test(raw);
  const safe = needsFormulaNeutralization ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  if (/[",\n\r]/.test(escaped) || needsFormulaNeutralization) {
    return `"${escaped}"`;
  }
  return escaped;
}

const VALID_OBJECT_CLASSES = new Set<ObjectClass>(['person', 'vehicle', 'building', 'road_blockage']);
const VALID_DAMAGE_SEVERITY = new Set<DamageSeverity>(['Intact', 'Minor', 'Major', 'Destroyed', 'Unknown']);

export interface ValidatedVisionDetection {
  detection_id: string;
  object_class: ObjectClass;
  bounding_box: BoundingBox;
  confidence: number | null;
  visual_evidence: string;
  uncertainty_indicators: string[];
  damage_severity: DamageSeverity;
  observable_changes: string;
  requires_human_review: boolean;
}

export interface ValidatedVisionResponse {
  detections: ValidatedVisionDetection[];
  commander_briefing: string[];
  telemetry_caveats: string[];
}

export function validateAiVisionResponse(
  payload: unknown,
  imageWidth: number,
  imageHeight: number
): { ok: true; data: ValidatedVisionResponse } | { ok: false; error: string } {
  if (!payload || typeof payload !== 'object' || hasDangerousPrototypeKeys(payload)) {
    return { ok: false, error: 'AI response payload is invalid or contains disallowed keys.' };
  }
  const obj = payload as Record<string, unknown>;
  if (!Array.isArray(obj.detections)) {
    return { ok: false, error: 'AI response missing detections array.' };
  }
  if (obj.detections.length > SECURITY_LIMITS.MAX_RECORDS) {
    return { ok: false, error: 'AI response exceeded maximum detection record cap.' };
  }

  const detections: ValidatedVisionDetection[] = [];
  for (let i = 0; i < obj.detections.length; i++) {
    const raw = obj.detections[i] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const cls = raw.object_class as ObjectClass;
    if (!VALID_OBJECT_CLASSES.has(cls)) {
      continue;
    }
    const bboxCheck = validateBoundingBox(raw.bounding_box, imageWidth, imageHeight);
    if (!bboxCheck.valid || !bboxCheck.clamped) {
      continue;
    }
    let confidence: number | null = null;
    if (raw.confidence !== null && raw.confidence !== undefined) {
      if (isFiniteNumber(raw.confidence) && raw.confidence >= 0 && raw.confidence <= 1) {
        confidence = Number(raw.confidence.toFixed(3));
      }
    }
    const sev = VALID_DAMAGE_SEVERITY.has(raw.damage_severity as DamageSeverity)
      ? (raw.damage_severity as DamageSeverity)
      : 'Unknown';

    detections.push({
      detection_id: sanitizePlainText(raw.detection_id || `DET-AI-${i + 1}`, 48),
      object_class: cls,
      bounding_box: bboxCheck.clamped,
      confidence,
      visual_evidence: sanitizePlainText(raw.visual_evidence || 'Visual feature observed.', 300),
      uncertainty_indicators: Array.isArray(raw.uncertainty_indicators)
        ? raw.uncertainty_indicators.map((u) => sanitizePlainText(u, 140)).filter(Boolean)
        : ['Model-derived bounding estimate requires analyst verification'],
      damage_severity: sev,
      observable_changes: sanitizePlainText(
        raw.observable_changes || 'Single-frame observation without verified pre-disaster baseline.',
        240
      ),
      requires_human_review: true,
    });
  }

  const commander_briefing = Array.isArray(obj.commander_briefing)
    ? obj.commander_briefing.map((b) => sanitizePlainText(b, 260)).filter(Boolean).slice(0, 8)
    : [];

  const telemetry_caveats = Array.isArray(obj.telemetry_caveats)
    ? obj.telemetry_caveats.map((c) => sanitizePlainText(c, 260)).filter(Boolean).slice(0, 8)
    : [];

  return {
    ok: true,
    data: {
      detections,
      commander_briefing,
      telemetry_caveats,
    },
  };
}
