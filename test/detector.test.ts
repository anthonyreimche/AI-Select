// The worker's detector: the model's answer for a photo is kept, so another
// target of the same model on the same photo runs no model again.

import { describe, expect, it, vi } from "vitest";
import * as mask from "../src/seg/mask";
import { Detector } from "../src/seg/detector";
import { SCENE_SIZE, SUBJECT_SIZE, type ModelRun } from "../src/seg/preprocess";

const sceneRun = (): ModelRun =>
  vi.fn(async () => {
    const plane = SCENE_SIZE * SCENE_SIZE;
    const output = new Float32Array(150 * plane);
    output.fill(10, 2 * plane, 3 * plane);
    return { output, planes: 150 };
  });

const req = (key: string, target: "sky" | "water" | "subject", final = true, width = 64, height = 32) => ({
  key,
  final,
  target,
  rgba: new Uint8ClampedArray(4 * width * height).fill(128),
  width,
  height,
});

describe("Detector", () => {
  it("refines the target's share at the photo's size, as bytes", async () => {
    const d = new Detector("scene", sceneRun());
    const sky = await d.detect(req("a", "sky"));
    expect(sky).toMatchObject({ width: 64, height: 32 });
    expect(sky.data[0]).toBeGreaterThan(250);
    const water = await d.detect(req("a", "water"));
    expect(water.data[0]).toBeLessThan(5);
  });

  it("runs the model once per photo for every target, and again for another photo", async () => {
    const run = sceneRun();
    const d = new Detector("scene", run);
    await d.detect(req("a", "sky"));
    await d.detect(req("a", "water"));
    expect(run).toHaveBeenCalledTimes(1);
    await d.detect(req("b", "sky"));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("runs the model again for the photo's own source after its camera preview", async () => {
    const run = sceneRun();
    const d = new Detector("scene", run);
    await d.detect(req("a", "sky", false));
    await d.detect(req("a", "sky", true));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("refines at the model's 1024 px, as Sky Replacement does, and hands back the photo's size", async () => {
    const refine = vi.spyOn(mask, "refineShare");
    try {
      const sky = await new Detector("scene", sceneRun()).detect(req("a", "sky", true, 2048, 1024));
      expect(refine).toHaveBeenCalledTimes(1);
      const [share, w, h, guide] = refine.mock.calls[0];
      expect([share.length, w, h, guide.width, guide.height, guide.data.length]).toEqual([1024 * 512, 1024, 512, 1024, 512, 4 * 1024 * 512]);
      expect(sky).toMatchObject({ width: 2048, height: 1024 });
      expect(sky.data.length).toBe(2048 * 1024);
      expect(sky.data[0]).toBeGreaterThan(250);
    } finally {
      refine.mockRestore();
    }
  });

  it("reads the subject model's first output", async () => {
    const run: ModelRun = vi.fn(async () => {
      const output = new Float32Array(SUBJECT_SIZE * SUBJECT_SIZE).fill(0.1);
      output.fill(0.9, 0, (SUBJECT_SIZE * SUBJECT_SIZE) / 2);
      return { output, planes: 1 };
    });
    const subject = await new Detector("subject", run).detect(req("a", "subject"));
    expect(subject.data[0]).toBeGreaterThan(250);
    expect(subject.data[64 * 32 - 1]).toBeLessThan(5);
  });

  it("refuses a target its model doesn't find", async () => {
    await expect(new Detector("scene", sceneRun()).detect(req("a", "subject"))).rejects.toThrow(/doesn't find subject/);
  });
});
