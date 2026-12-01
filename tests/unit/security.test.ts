import { describe, expect, it } from 'vitest';
import {
  safeParseCsv,
  safeParseJson,
  SECURITY_LIMITS,
  validateBoundingBox,
  validateCameraIntrinsics,
  validateCoordinates,
  validateFileSignature,
  validateUploadMetadata,
} from '../../src/validation/security';

describe('Security and Input Validation', () => {
  it('rejects malformed JSON and dangerous prototype keys', () => {
    const malformed = safeParseJson('{"a": 1,');
    expect(malformed.ok).toBe(false);

    const protoAttack = safeParseJson('{"__proto__": {"polluted": true}}');
    expect(protoAttack.ok).toBe(false);

    const ctorAttack = safeParseJson('{"nested": {"constructor": {"x": 1}}}');
    expect(ctorAttack.ok).toBe(false);
  });

  it('rejects malformed CSV payloads', () => {
    const unclosed = safeParseCsv('col1,col2\n"unterminated,val');
    expect(unclosed.ok).toBe(false);

    const mismatch = safeParseCsv('col1,col2\nonly_one_col');
    expect(mismatch.ok).toBe(false);
  });

  it('enforces WGS84 latitude/longitude bounds and finite numbers', () => {
    expect(validateCoordinates(13.0, 80.2).valid).toBe(true);
    expect(validateCoordinates(95.0, 80.2).valid).toBe(false);
    expect(validateCoordinates(13.0, -185.0).valid).toBe(false);
    expect(validateCoordinates(Number.NaN, 80.2).valid).toBe(false);
    expect(validateCoordinates(13.0, Number.POSITIVE_INFINITY).valid).toBe(false);
  });

  it('rejects invalid camera intrinsics and bounding boxes', () => {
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

    expect(validateBoundingBox([10, 10, -5, 20], 1280, 720).valid).toBe(false);
    expect(validateBoundingBox([10, 10, Number.NaN, 20], 1280, 720).valid).toBe(false);
  });

  it('rejects unsupported file types, oversized files, and bad magic signatures', () => {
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

    const fakePng = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b]);
    expect(validateFileSignature(fakePng, 'image/png').valid).toBe(false);
  });
});
