import type {
  BoundingBox,
  CameraIntrinsics,
  CameraOrientation,
  GNSSTelemetry,
  GnssPose,
  ObjectClass,
  RawDetection,
  SensorModality,
} from '../types/domain';
import {
  isFiniteNumber,
  isPlainObject,
  safeParseCsv,
  safeParseJson,
  sanitizePlainText,
  SECURITY_LIMITS,
  validateBoundingBox,
  validateCameraIntrinsics,
  validateCoordinates,
  validateFileSignature,
  validateGnssPose,
  validateIsoTimestamp,
  validateUploadMetadata,
} from '../validation/security';
import { resizeImageFile, sampleUavVideoFrames, type SampledVideoFrame } from '../vision/videoProcessor';

export interface ParsedTelemetryUpload {
  kind: 'telemetry-json';
  intrinsics?: CameraIntrinsics | null;
  pose?: GnssPose | null;
  detections?: RawDetection[];
  warnings: string[];
}

export interface ParsedCsvUpload {
  kind: 'detections-csv';
  detections: RawDetection[];
  warnings: string[];
}

export interface ParsedGeoJsonUpload {
  kind: 'geojson';
  featureCount: number;
  points: Array<{ id: string; label: string; lat: number; lon: number }>;
  warnings: string[];
}

export interface ParsedImageUpload {
  kind: 'image';
  fileName: string;
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  processingDurationMs: number;
}

export interface ParsedVideoUpload {
  kind: 'video';
  fileName: string;
  frames: SampledVideoFrame[];
  processingDurationMs: number;
}

export type IngestionResult =
  | ParsedTelemetryUpload
  | ParsedCsvUpload
  | ParsedGeoJsonUpload
  | ParsedImageUpload
  | ParsedVideoUpload;

const VALID_CLASSES = new Set<ObjectClass>(['person', 'vehicle', 'building', 'road_blockage']);
const VALID_MODALITIES = new Set<SensorModality>(['Optical', 'SAR', 'Hyperspectral', 'UAV']);

export async function ingestUploadedFile(
  file: File,
  options: {
    videoIntervalSec?: number;
    maxVideoFrames?: number;
    maxImageDimension?: number;
    signal?: AbortSignal;
  } = {}
): Promise<IngestionResult> {
  if (options.signal?.aborted) {
    throw new DOMException('File ingestion cancelled.', 'AbortError');
  }

  const metaCheck = validateUploadMetadata({
    name: file.name,
    size: file.size,
    type: file.type,
  });
  if (!metaCheck.valid || !metaCheck.category) {
    throw new Error(metaCheck.error || 'Unsupported file upload.');
  }

  if (metaCheck.category === 'image') {
    const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const inferredMime =
      file.type ||
      (file.name.toLowerCase().endsWith('.png')
        ? 'image/png'
        : file.name.toLowerCase().endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg');
    const sigCheck = validateFileSignature(headerSlice, inferredMime);
    if (!sigCheck.valid) {
      throw new Error(sigCheck.reason || 'Image binary signature mismatch.');
    }
    const resized = await resizeImageFile(file, options.maxImageDimension ?? 1280);
    return {
      kind: 'image',
      fileName: sanitizePlainText(file.name, 120),
      ...resized,
    };
  }

  if (metaCheck.category === 'video') {
    const { frames, processingDurationMs } = await sampleUavVideoFrames(file, {
      sampleIntervalSec: options.videoIntervalSec ?? 1.5,
      maxFrames: options.maxVideoFrames ?? 5,
      maxDimension: options.maxImageDimension ?? 960,
      signal: options.signal,
    });
    if (frames.length === 0) {
      throw new Error('Could not extract any valid video frames.');
    }
    return {
      kind: 'video',
      fileName: sanitizePlainText(file.name, 120),
      frames,
      processingDurationMs,
    };
  }

  const text = await file.text();

  if (metaCheck.category === 'json') {
    const parsed = safeParseJson<Record<string, unknown>>(text, SECURITY_LIMITS.MAX_DATA_BYTES);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    const obj = parsed.data;
    const warnings: string[] = [];
    let intrinsics: CameraIntrinsics | null | undefined;
    let pose: GnssPose | null | undefined;

    if (obj.cameraIntrinsics !== undefined) {
      if (obj.cameraIntrinsics === null) {
        intrinsics = null;
        warnings.push('Telemetry explicitly set cameraIntrinsics to null; coordinates will remain null.');
      } else {
        if (!isPlainObject(obj.cameraIntrinsics)) {
          throw new Error('Invalid cameraIntrinsics: expected an object.');
        }
        const ic = validateCameraIntrinsics(obj.cameraIntrinsics as Partial<CameraIntrinsics>);
        if (!ic.valid) throw new Error(`Invalid cameraIntrinsics: ${ic.error}`);
        intrinsics = obj.cameraIntrinsics as unknown as CameraIntrinsics;
      }
    }

    if (obj.gnssPose !== undefined) {
      if (obj.gnssPose === null) {
        pose = null;
        warnings.push('Telemetry explicitly set gnssPose to null; coordinates will remain null.');
      } else {
        if (!isPlainObject(obj.gnssPose)) {
          throw new Error('Invalid gnssPose: expected an object.');
        }
        const pc = validateGnssPose(obj.gnssPose as Partial<GnssPose>);
        if (!pc.valid) throw new Error(`Invalid gnssPose: ${pc.error}`);
        pose = obj.gnssPose as unknown as GnssPose;
      }
    } else if (obj.gnssTelemetry !== undefined || obj.cameraOrientation !== undefined) {
      if (obj.gnssTelemetry === null || obj.cameraOrientation === null) {
        pose = null;
        warnings.push('Telemetry explicitly nulled gnssTelemetry/cameraOrientation; coordinates will remain null.');
      } else if (isPlainObject(obj.gnssTelemetry) && isPlainObject(obj.cameraOrientation)) {
        const mergedPose: Partial<GnssPose> = {
          ...(obj.gnssTelemetry as Partial<GNSSTelemetry>),
          ...(obj.cameraOrientation as Partial<CameraOrientation>),
        };
        const pc = validateGnssPose(mergedPose);
        if (!pc.valid) throw new Error(`Invalid gnssTelemetry/cameraOrientation: ${pc.error}`);
        pose = mergedPose as GnssPose;
      } else {
        throw new Error('Both gnssTelemetry and cameraOrientation objects must be provided together.');
      }
    }

    const detections: RawDetection[] = [];
    if (Array.isArray(obj.detections)) {
      if (obj.detections.length > SECURITY_LIMITS.MAX_RECORDS) {
        throw new Error(`Detections exceed limit of ${SECURITY_LIMITS.MAX_RECORDS} records.`);
      }
      for (let i = 0; i < obj.detections.length; i++) {
        const rawItem = obj.detections[i];
        if (!isPlainObject(rawItem)) {
          warnings.push(`Skipped record #${i + 1}: detection item is not an object.`);
          continue;
        }
        const d = rawItem;
        const cls = d.object_class as ObjectClass;
        if (!VALID_CLASSES.has(cls)) {
          warnings.push(`Skipped record #${i + 1}: invalid object_class.`);
          continue;
        }
        const iw = isFiniteNumber(d.image_width) ? d.image_width : intrinsics?.imageWidth ?? 1280;
        const ih = isFiniteNumber(d.image_height) ? d.image_height : intrinsics?.imageHeight ?? 720;
        const bboxCheck = validateBoundingBox(d.bounding_box, iw, ih);
        if (!bboxCheck.valid || !bboxCheck.clamped) {
          warnings.push(`Skipped record #${i + 1}: ${bboxCheck.error}`);
          continue;
        }
        detections.push({
          detection_id: sanitizePlainText(d.detection_id || `USR-JSON-${i + 1}`, 48),
          object_class: cls,
          bounding_box: bboxCheck.clamped,
          confidence:
            isFiniteNumber(d.confidence) && d.confidence >= 0 && d.confidence <= 1
              ? d.confidence
              : null,
          image_width: iw,
          image_height: ih,
          sensor_modality: VALID_MODALITIES.has(d.sensor_modality as SensorModality)
            ? (d.sensor_modality as SensorModality)
            : 'UAV',
          timestamp: validateIsoTimestamp(d.timestamp)
            ? String(d.timestamp)
            : new Date().toISOString(),
          visual_evidence: sanitizePlainText(d.visual_evidence || 'Uploaded JSON observation', 240),
          uncertainty_indicators: ['Imported from user JSON telemetry'],
        });
      }
    }

    if (intrinsics === undefined && pose === undefined && detections.length === 0) {
      throw new Error('JSON file did not contain cameraIntrinsics, gnssPose, or detections.');
    }

    return {
      kind: 'telemetry-json',
      intrinsics,
      pose,
      detections: detections.length > 0 ? detections : undefined,
      warnings,
    };
  }

  if (metaCheck.category === 'csv') {
    const csvRes = safeParseCsv(text, SECURITY_LIMITS.MAX_DATA_BYTES);
    if (!csvRes.ok) {
      throw new Error(csvRes.error);
    }
    const detections: RawDetection[] = [];
    const warnings: string[] = [];

    for (let i = 0; i < csvRes.rows.length; i++) {
      const row = csvRes.rows[i];
      const cls = row.object_class as ObjectClass;
      if (!VALID_CLASSES.has(cls)) {
        warnings.push(`Row ${i + 2}: invalid object_class "${row.object_class}".`);
        continue;
      }
      const x = Number(row.x);
      const y = Number(row.y);
      const width = Number(row.width);
      const height = Number(row.height);
      const iw = Number(row.image_width || 1280);
      const ih = Number(row.image_height || 720);
      const bbox: BoundingBox = [x, y, width, height];
      const bboxCheck = validateBoundingBox(bbox, iw, ih);
      if (!bboxCheck.valid || !bboxCheck.clamped) {
        warnings.push(`Row ${i + 2}: ${bboxCheck.error}`);
        continue;
      }
      const confNum = row.confidence !== undefined && row.confidence !== '' ? Number(row.confidence) : null;
      detections.push({
        detection_id: sanitizePlainText(row.detection_id || `USR-CSV-${i + 1}`, 48),
        object_class: cls,
        bounding_box: bboxCheck.clamped,
        confidence:
          confNum !== null && isFiniteNumber(confNum) && confNum >= 0 && confNum <= 1
            ? confNum
            : null,
        image_width: iw,
        image_height: ih,
        sensor_modality: VALID_MODALITIES.has(row.sensor_modality as SensorModality)
          ? (row.sensor_modality as SensorModality)
          : 'Optical',
        timestamp: validateIsoTimestamp(row.timestamp)
          ? row.timestamp
          : new Date().toISOString(),
        visual_evidence: sanitizePlainText(row.visual_evidence || 'Uploaded CSV detection record', 240),
        uncertainty_indicators: ['Imported from user CSV detection file'],
      });
    }

    if (detections.length === 0) {
      throw new Error('CSV contained zero valid detection records.');
    }

    return {
      kind: 'detections-csv',
      detections,
      warnings,
    };
  }

  // GeoJSON
  const parsedGeo = safeParseJson<Record<string, unknown>>(text, SECURITY_LIMITS.MAX_DATA_BYTES);
  if (!parsedGeo.ok) {
    throw new Error(parsedGeo.error);
  }
  const gj = parsedGeo.data;
  if (gj.type !== 'FeatureCollection' || !Array.isArray(gj.features)) {
    throw new Error('Invalid GeoJSON: root must be a FeatureCollection with a features array.');
  }
  if (gj.features.length > SECURITY_LIMITS.MAX_RECORDS) {
    throw new Error(`GeoJSON exceeds ${SECURITY_LIMITS.MAX_RECORDS} features limit.`);
  }
  const points: Array<{ id: string; label: string; lat: number; lon: number }> = [];
  const warnings: string[] = [];

  for (let i = 0; i < gj.features.length; i++) {
    const rawFeat = gj.features[i];
    if (!isPlainObject(rawFeat)) {
      warnings.push(`Feature #${i + 1}: skipped non-object feature entry.`);
      continue;
    }
    const geom = isPlainObject(rawFeat.geometry) ? rawFeat.geometry : null;
    if (!geom) {
      warnings.push(`Feature #${i + 1}: null geometry retained.`);
      continue;
    }
    if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const lon = geom.coordinates[0];
      const lat = geom.coordinates[1];
      const check = validateCoordinates(lat, lon);
      if (!check.valid) {
        throw new Error(`GeoJSON Feature #${i + 1}: ${check.error}`);
      }
      const props = isPlainObject(rawFeat.properties) ? rawFeat.properties : {};
      points.push({
        id: sanitizePlainText(String(props.detection_id || props.id || `GJ-${i + 1}`), 48),
        label: sanitizePlainText(String(props.label || props.object_class || 'Uploaded Point'), 80),
        lat: lat as number,
        lon: lon as number,
      });
    }
  }

  return {
    kind: 'geojson',
    featureCount: gj.features.length,
    points,
    warnings,
  };
}

export const EXAMPLE_TEMPLATES = {
  telemetryJson: JSON.stringify(
    {
      cameraIntrinsics: {
        focalLengthMm: 24,
        sensorWidthMm: 36,
        sensorHeightMm: 24,
        imageWidth: 1280,
        imageHeight: 720,
        principalPointX: 640,
        principalPointY: 360,
      },
      gnssPose: {
        latitude: 13.0285,
        longitude: 80.2645,
        altitudeAglMeters: 180,
        yawDeg: 0,
        pitchDeg: -90,
        rollDeg: 0,
        timestamp: '2026-11-30T09:00:00Z',
      },
      detections: [
        {
          detection_id: 'TPL-001',
          object_class: 'building',
          bounding_box: [420, 240, 140, 110],
          confidence: 0.89,
          image_width: 1280,
          image_height: 720,
          sensor_modality: 'UAV',
          timestamp: '2026-11-30T09:00:00Z',
          visual_evidence: 'Sample building footprint near flooded street.',
        },
      ],
    },
    null,
    2
  ),
  detectionsCsv: [
    'detection_id,object_class,x,y,width,height,confidence,image_width,image_height,sensor_modality,timestamp,visual_evidence',
    'CSV-001,vehicle,540,340,62,48,0.85,1280,720,UAV,2026-11-30T09:00:00Z,Stranded vehicle on flooded intersection',
    'CSV-002,road_blockage,610,300,110,70,0.91,1280,720,Optical,2026-11-30T09:00:00Z,Fallen tree blocking eastbound lane',
  ].join('\n'),
  sampleGeoJson: JSON.stringify(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [80.2645, 13.0285] },
          properties: { id: 'GJ-REF-1', label: 'Uploaded Reference Marker', object_class: 'building' },
        },
      ],
    },
    null,
    2
  ),
};
