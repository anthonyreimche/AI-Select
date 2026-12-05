// What the models read and what is made of their answers: the scene model's
// classes added up into the choices, tiles over a large photo, and the
// subject model's answer stretched to fill 0 to 1.

import { describe, expect, it, vi } from "vitest";
import { groupShares, maskSize, refineShare } from "../src/seg/mask";
import { SCENE_SIZE, SUBJECT_SIZE, detectScene, detectSubject, modelInput, stretch, tilePositions, type ModelRun } from "../src/seg/preprocess";

describe("groupShares", () => {
  it("softmaxes over every class and adds up each group's", () => {
    // 4 classes, 2 pixels, plane by plane.
    const logits = [0, 0, Math.log(2), 0, 0, Math.log(3), 0, 0];
    const [a, b] = groupShares(logits, 4, 2, [[0, 1], [2]]);
    expect(a[0]).toBeCloseTo(3 / 5);
    expect(b[0]).toBeCloseTo(1 / 5);
    expect(a[1]).toBeCloseTo(2 / 6);
    expect(b[1]).toBeCloseTo(3 / 6);
  });

  it("ignores a class past those the model has", () => {
    const [share] = groupShares([0, 0], 2, 1, [[1, 200]]);
    expect(share[0]).toBeCloseTo(0.5);
  });
});

describe("modelInput", () => {
  it("lays out three normalized planes at the model's size", () => {
    const rgba = new Uint8ClampedArray([255, 0, 128, 255]);
    const t = modelInput(rgba, 1, 1, 2);
    expect(t.length).toBe(12);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229);
    expect(t[4]).toBeCloseTo((0 - 0.456) / 0.224);
    expect(t[8]).toBeCloseTo((128 / 255 - 0.406) / 0.225);
  });

  it("divides by the scale given, as the subject model wants", () => {
    const t = modelInput(new Uint8ClampedArray([100, 100, 100, 255]), 1, 1, 1, 100);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229);
  });
});

describe("tiles", () => {
  it("covers a side with half-overlapping tiles, end to end", () => {
    expect(tilePositions(400)).toEqual([0]);
    expect(tilePositions(1024)).toEqual([0, 256, 512]);
    expect(tilePositions(683)).toEqual([0, 171]);
  });
});

const fakeScene = (planes: number, hot: number): ModelRun =>
  vi.fn(async () => {
    const plane = SCENE_SIZE * SCENE_SIZE;
    const output = new Float32Array(planes * plane);
    output.fill(10, hot * plane, (hot + 1) * plane);
    return { output, planes };
  });

describe("detectScene", () => {
  it("answers each group at the mask's size from one pass over a small photo", async () => {
    const run = fakeScene(150, 2);
    const raw = await detectScene(run, new Uint8ClampedArray(4 * 300 * 200), 300, 200, [[2], [12]]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(raw).toMatchObject({ width: 300, height: 200 });
    expect(raw.shares[0][0]).toBeGreaterThan(0.99);
    expect(raw.shares[1][0]).toBeLessThan(0.01);
  });

  it("reads a large photo whole and then in tiles, at most 1024 on the long edge", async () => {
    const run = fakeScene(150, 12);
    const raw = await detectScene(run, new Uint8ClampedArray(4 * 2048 * 1366), 2048, 1366, [[12]]);
    expect(maskSize(2048, 1366)).toEqual({ width: 1024, height: 683 });
    expect(raw).toMatchObject({ width: 1024, height: 683 });
    expect(run).toHaveBeenCalledTimes(1 + 3 * 2);
    expect(raw.shares[0][500 * 1024 + 500]).toBeGreaterThan(0.99);
  });
});

describe("detectSubject", () => {
  it("stretches the model's answer to fill 0 to 1, at the mask's size", async () => {
    const run: ModelRun = async () => {
      const output = new Float32Array(7 * SUBJECT_SIZE * SUBJECT_SIZE).fill(0.2);
      output.fill(0.6, 0, (SUBJECT_SIZE * SUBJECT_SIZE) / 2);
      return { output, planes: 7 };
    };
    const raw = await detectSubject(run, new Uint8ClampedArray(4 * 64 * 64).fill(200), 64, 64);
    expect(raw).toMatchObject({ width: 64, height: 64 });
    expect(raw.shares[0][0]).toBeCloseTo(1);
    expect(raw.shares[0][64 * 64 - 1]).toBeCloseTo(0);
  });

  it("finds nothing in a flat answer", () => {
    expect([...stretch([0.3, 0.3, 0.3])]).toEqual([0, 0, 0]);
  });
});

describe("refineShare", () => {
  const w = 512;
  const h = 32;
  const photo = new Uint8ClampedArray(4 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) photo.fill(x < 251 ? 230 : 20, 4 * (y * w + x), 4 * (y * w + x) + 3);
  const at = (data: Float32Array, x: number) => data[16 * w + x];

  it("sharpens a soft answer onto the photo's own edge", () => {
    // The model's answer fades from x = 241 to 261 across the photo's edge at 251.
    const rough = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rough[y * w + x] = Math.min(1, Math.max(0, (261 - x) / 20));
    const fine = refineShare(rough, w, h, { data: photo, width: w, height: h });
    expect(at(fine, 246)).toBeGreaterThan(at(rough, 246));
    expect(at(fine, 256)).toBeLessThan(at(rough, 256));
    expect(at(fine, 100)).toBeGreaterThan(0.95);
    expect(at(fine, 400)).toBeLessThan(0.05);
  });

  it("brings a share found smaller up to the photo's size", () => {
    const rough = new Float32Array(256 * 16).fill(1);
    const fine = refineShare(rough, 256, 16, { data: photo, width: w, height: h });
    expect(fine.length).toBe(w * h);
    expect(Math.min(...fine)).toBeGreaterThan(0.99);
  });
});
