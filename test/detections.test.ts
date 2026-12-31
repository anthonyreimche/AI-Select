// A photo's detections round-trip through the bytes kept with it, and are
// named by the target, the model's file and the photo's source, never by the
// edit.

import { describe, expect, it } from "vitest";
import {
  covers,
  decodeDetections,
  detectionRev,
  encodeDetections,
  packDetections,
  sourceKeyOf,
  unpackDetections,
  type Detection,
} from "../src/detections";
import { MODELS } from "../src/models";

const entry = (target: Detection["target"], fill: number): Detection => ({
  target,
  rev: "abcd1234",
  width: 3,
  height: 2,
  data: new Uint8Array(6).fill(fill),
});

describe("detections blob", () => {
  it("round-trips entries", () => {
    const out = decodeDetections(encodeDetections([entry("sky", 7), entry("subject", 200)]));
    expect(out?.map((e) => [e.target, e.rev, e.width, e.height, [...e.data]])).toEqual([
      ["sky", "abcd1234", 3, 2, [7, 7, 7, 7, 7, 7]],
      ["subject", "abcd1234", 3, 2, [200, 200, 200, 200, 200, 200]],
    ]);
  });

  it("rejects an unknown version, a truncated blob and nonsense", () => {
    const bytes = encodeDetections([entry("sky", 1)]);
    const future = bytes.slice();
    future[0] = 99;
    expect(decodeDetections(future)).toBeNull();
    expect(decodeDetections(bytes.slice(0, bytes.length - 2))).toBeNull();
    expect(decodeDetections(new Uint8Array([1]))).toBeNull();
    expect(decodeDetections(new Uint8Array(0))).toBeNull();
    expect(decodeDetections(encodeDetections([{ ...entry("sky", 1), target: "clouds" as Detection["target"] }]))).toBeNull();
  });

  it("packs a soft mask small and reads it back", async () => {
    const width = 512;
    const height = 256;
    const data = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) data.fill(255, y * width, y * width + (width >> 1));
    const packed = await packDetections([{ target: "water", rev: "r1", width, height, data }]);
    expect(packed.length).toBeLessThan(data.length / 20);
    const [back] = (await unpackDetections(packed)) ?? [];
    expect(back.target).toBe("water");
    expect(back.data).toEqual(data);
  });

  it("reads nothing from bytes it didn't pack", async () => {
    await expect(unpackDetections(new Uint8Array([2, 1, 2, 3]))).resolves.toBeNull();
    await expect(unpackDetections(encodeDetections([entry("sky", 1)]))).resolves.toBeNull();
  });
});

describe("what a detection is made for", () => {
  const photo = { id: "p1", relPath: "a/IMG_1.CR2", fileSize: 1234, rotation: 0 };

  it("shares a virtual copy's source with its original", () => {
    expect(sourceKeyOf({ ...photo, id: "v1", copyOf: "p1" })).toBe(sourceKeyOf(photo));
  });

  it("changes with the target, the model, the file and a rotation", () => {
    const key = sourceKeyOf(photo);
    const rev = detectionRev("sky", "aa", key);
    expect(detectionRev("water", "aa", key)).not.toBe(rev);
    expect(detectionRev("sky", "bb", key)).not.toBe(rev);
    expect(detectionRev("sky", "aa", sourceKeyOf({ ...photo, fileSize: 99 }))).not.toBe(rev);
    expect(detectionRev("sky", "aa", sourceKeyOf({ ...photo, rotation: 90 }))).not.toBe(rev);
    expect(detectionRev("sky", "aa", key)).toBe(rev);
  });

  it("changes when the file is saved again at the same size", () => {
    const key = sourceKeyOf(photo);
    const saved = sourceKeyOf({ ...photo, fileRevision: "c7028d94d949fde5.mybb2eqc" });
    expect(saved).not.toBe(key);
    expect(sourceKeyOf({ ...photo, fileRevision: "05bc46639c409371.mybb2exm" })).not.toBe(saved);
  });

  it("stays when a file read again holds what it did", () => {
    expect(sourceKeyOf({ ...photo, fileRevision: "c7028d94d949fde5" })).toBe(sourceKeyOf(photo));
  });

  it("matches what 1.1.1 kept with a photo", () => {
    const kept = { id: "1ae607cc-477a-407d-816a-f5a5480367b4", relPath: "scene.tif", fileSize: 5121740, rotation: 0 };
    expect(detectionRev("subject", MODELS.subject.sha256, sourceKeyOf(kept))).toBe("ab060a71");
  });
});

describe("whether a detection found its target", () => {
  const raster = (n: number, hits: number, level = 255) => {
    const data = new Uint8Array(n);
    data.fill(level, 0, hits);
    return { width: n, height: 1, data };
  };

  it("counts a thousandth of the photo at more than half as found", () => {
    expect(covers(raster(10_000, 10))).toBe(true);
    expect(covers(raster(10_000, 9))).toBe(false);
    expect(covers(raster(10_000, 5_000, 127))).toBe(false);
    expect(covers(raster(10_000, 10, 128))).toBe(true);
  });

  it("finds nothing in an empty detection", () => {
    expect(covers(raster(100, 0))).toBe(false);
  });
});
