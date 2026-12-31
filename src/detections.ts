// AI Select, a Safelight extension (GPL-3.0-or-later).
// A photo's detections, kept with the photo (api.develop.putPhotoData), so
// reopening or exporting it runs no model again. A detection depends on the
// photo's source and the model alone, not on its edit: the same sky is found
// whatever the exposure. The layout follows Fuzzy Select's regions: version,
// count, then per entry its target and the revision it was made for (each a
// u16 length and UTF-8), width and height (u32) and its bytes, the whole
// deflated after a one-byte tag.

import type { Raster } from "./shape";
import { isTargetId, type TargetId } from "./targets";

export const DATA_KEY = "detections";
/** The long edge a detection is made at: the most a mask component's raster
 *  takes. */
export const DETECT_EDGE = 2048;
/** Bumped when a change to the detection makes older ones worth redoing. */
export const DETECTION_VERSION = 1;

const VERSION = 1;
const PACKED_VERSION = 2;
const HEADER_BYTES = 3;
const MAX_ENTRIES = 16;
const MAX_UNPACKED_BYTES = MAX_ENTRIES * (DETECT_EDGE * DETECT_EDGE + 1024);

export interface Detection extends Raster {
  target: TargetId;
  /** What it was made from: detectionRev's answer. */
  rev: string;
}

/** A short hash of `text` (FNV-1a), for naming what it describes. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** What tells one photo's source from another. Safelight before 3.3.1 gives no
 *  fileRevision. */
export interface PhotoSource {
  id: string;
  copyOf?: string;
  relPath: string;
  fileSize: number;
  rotation?: number;
  fileRevision?: string;
}

/** The revision of a photo whose file is known to hold something else than when
 *  it was imported. One without a dot names contents read again and found as
 *  they were. */
export function contentsChange({ fileRevision }: PhotoSource): string | undefined {
  return fileRevision?.includes(".") ? fileRevision : undefined;
}

/** What a photo's source is: a virtual copy shares its original's, and a file
 *  replaced or saved again, or a rotation, reads as another source. */
export function sourceKeyOf(photo: PhotoSource): string {
  const change = contentsChange(photo);
  return `${photo.copyOf ?? photo.id}|${photo.relPath}|${photo.fileSize}|${photo.rotation ?? 0}${change ? `|${change}` : ""}`;
}

export function detectionRev(target: TargetId, modelSha: string, sourceKey: string): string {
  return hash(`${target}|${modelSha}|${sourceKey}|${DETECT_EDGE}|${DETECTION_VERSION}`);
}

/** The share of the photo a detection must cover, at more than half, to have
 *  found its target. */
export const FOUND_SHARE = 0.001;

/** Whether `detection` found its target anywhere in the photo. */
export function covers(detection: Raster): boolean {
  const { data } = detection;
  const needed = Math.max(1, Math.round(data.length * FOUND_SHARE));
  let hits = 0;
  for (let i = 0; i < data.length; i++) if (data[i] >= 128 && ++hits >= needed) return true;
  return false;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeDetections(entries: readonly Detection[]): Uint8Array {
  const strings = entries.map((e) => [e.target, e.rev].map((s) => encoder.encode(s)));
  let size = HEADER_BYTES;
  entries.forEach((e, i) => {
    size += strings[i].reduce((n, s) => n + 2 + s.length, 0) + 8 + e.data.length;
  });
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out[0] = VERSION;
  view.setUint16(1, entries.length, true);
  let at = HEADER_BYTES;
  entries.forEach((e, i) => {
    for (const s of strings[i]) {
      view.setUint16(at, s.length, true);
      out.set(s, at + 2);
      at += 2 + s.length;
    }
    view.setUint32(at, e.width, true);
    view.setUint32(at + 4, e.height, true);
    out.set(e.data, at + 8);
    at += 8 + e.data.length;
  });
  return out;
}

/** Null for anything that isn't a blob this version wrote whole. */
export function decodeDetections(bytes: Uint8Array): Detection[] | null {
  if (bytes.length < HEADER_BYTES || bytes[0] !== VERSION) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(1, true);
  if (count > MAX_ENTRIES) return null;
  const entries: Detection[] = [];
  let at = HEADER_BYTES;
  for (let i = 0; i < count; i++) {
    const strings: string[] = [];
    for (let s = 0; s < 2; s++) {
      if (at + 2 > bytes.length) return null;
      const length = view.getUint16(at, true);
      if (at + 2 + length > bytes.length) return null;
      strings.push(decoder.decode(bytes.subarray(at + 2, at + 2 + length)));
      at += 2 + length;
    }
    if (at + 8 > bytes.length) return null;
    const width = view.getUint32(at, true);
    const height = view.getUint32(at + 4, true);
    at += 8;
    const n = width * height;
    const target = strings[0];
    if (!isTargetId(target) || width > DETECT_EDGE || height > DETECT_EDGE || at + n > bytes.length) return null;
    entries.push({ target, rev: strings[1], width, height, data: bytes.slice(at, at + n) });
    at += n;
  }
  return entries;
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array | null> {
  const writer = stream.writable.getWriter();
  writer.write(new Uint8Array(bytes)).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** The layout, deflated: a soft mask shrinks to a small fraction of its pixels. */
export async function packDetections(entries: readonly Detection[]): Promise<Uint8Array> {
  const deflated = await transform(encodeDetections(entries), new CompressionStream("deflate"), Infinity);
  if (!deflated) throw new RangeError("detections too large to pack");
  const out = new Uint8Array(1 + deflated.length);
  out[0] = PACKED_VERSION;
  out.set(deflated, 1);
  return out;
}

/** Null for anything this version didn't pack. */
export async function unpackDetections(bytes: Uint8Array): Promise<Detection[] | null> {
  if (bytes.length < 2 || bytes[0] !== PACKED_VERSION) return null;
  try {
    const inflated = await transform(bytes.subarray(1), new DecompressionStream("deflate"), MAX_UNPACKED_BYTES);
    return inflated && decodeDetections(inflated);
  } catch {
    return null;
  }
}
