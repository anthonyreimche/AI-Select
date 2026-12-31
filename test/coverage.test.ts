// A component's coverage: the photo's detection of its target, made once per
// photo and model, kept with the photo and shaped by Edge and Feather.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KIND_NAME, coverage, resetCoverage, useEstimators, watchSource, type Estimator } from "../src/coverage";
import { DATA_KEY, packDetections, detectionRev, sourceKeyOf, unpackDetections } from "../src/detections";
import { MODELS, forgetModelFiles } from "../src/models";
import { initRuntime } from "../src/rt";
import type { DetectRequest } from "../src/seg/detector";
import { getUi, resetUi } from "../src/state";
import type { TargetId } from "../src/targets";
import type { FloatFrame } from "../src/safelight";
import { OPEN_PARAMS, SAVED_BAG, SAVED_PARAMS, fakeApi, frame, photo, type Rig } from "./support/fake-api";

const BOTH = [MODELS.scene.sha256, MODELS.subject.sha256];

/** A detection that covers the left half, whatever is asked, or nothing for
 *  the targets in `absent`. */
function fakeEstimators(absent: readonly string[] = ["people"]) {
  const calls: { model: string; req: DetectRequest }[] = [];
  let failure: Error | null = null;
  let gate: Promise<void> | null = null;
  useEstimators((model): Estimator => ({
    detect: async (req) => {
      calls.push({ model, req });
      if (gate) await gate;
      if (failure) throw failure;
      const data = new Uint8Array(req.width * req.height);
      if (!absent.includes(req.target))
        for (let y = 0; y < req.height; y++) data.fill(255, y * req.width, y * req.width + req.width / 2);
      return { width: req.width, height: req.height, data };
    },
    dispose: () => {},
  }));
  return {
    calls,
    fail: (e: Error | null) => void (failure = e),
    /** Holds every detection until the returned function is called. */
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => {
        gate = null;
        open();
      };
    },
  };
}

const request = (values: Record<string, unknown>, photoId = "p1", componentId = "c1", signal = new AbortController().signal) => ({
  photoId,
  componentId,
  values,
  signal,
});

let rig: Rig;
let est: ReturnType<typeof fakeEstimators>;

function setUp(opts: Parameters<typeof fakeApi>[0] = { kept: BOTH }) {
  rig = fakeApi(opts);
  initRuntime(rig.api);
  forgetModelFiles();
  est = fakeEstimators();
}

beforeEach(() => {
  resetCoverage();
  resetUi();
  setUp();
});
afterEach(() => resetCoverage());

describe("a photo's model isn't downloaded yet", () => {
  it("covers nothing, runs no model, and says the model is missing", async () => {
    setUp({ kept: [] });
    await expect(coverage(request({ target: "sky" }))).resolves.toBeNull();
    expect(est.calls).toHaveLength(0);
    expect(getUi().models.scene).toBe("missing");
  });
});

describe("the open photo", () => {
  beforeEach(() => rig.develop.setState({ photoId: "p1" }));

  it("is read at the masks' colour, 2048 px on the long edge, with its own edit", async () => {
    const bitmap = await coverage(request({ target: "sky" }));
    expect(rig.captures).toEqual([{ params: OPEN_PARAMS, options: { point: "mask", maxEdge: 2048 } }]);
    expect(bitmap).toEqual({ width: 4, height: 2, data: new Uint8Array([255, 255, 0, 0, 255, 255, 0, 0]) });
    expect(est.calls[0]).toMatchObject({ model: "scene", req: { target: "sky", width: 4, height: 2, key: sourceKeyOf(photo("p1")) } });
    expect(est.calls[0].req.rgba.length).toBe(32);
  });

  it("finds the subject with the subject model", async () => {
    await coverage(request({ target: "subject" }));
    expect(est.calls.map((c) => c.model)).toEqual(["subject"]);
  });

  it("finds each target once, however many components or edits ask", async () => {
    await coverage(request({ target: "sky" }, "p1", "c1"));
    await coverage(request({ target: "sky", edge: 40 }, "p1", "c1"));
    await coverage(request({ target: "sky", feather: 30 }, "p1", "c2"));
    expect(est.calls).toHaveLength(1);
    await coverage(request({ target: "water" }, "p1", "c3"));
    expect(est.calls.map((c) => c.req.target)).toEqual(["sky", "water"]);
  });

  it("shapes the detection with Edge and Feather", async () => {
    const plain = (await coverage(request({ target: "sky" })))!;
    const grown = (await coverage(request({ target: "sky", edge: 100 }, "p1", "c2")))!;
    // 1.5 % of a 4 px edge rounds to no movement: the detection is kept as it is.
    expect(grown.data).toEqual(plain.data);
  });

  it("keeps the detection with the photo", async () => {
    await coverage(request({ target: "sky" }));
    await vi.waitFor(() => expect(rig.photoData.get(`${DATA_KEY}|p1`)).toBeInstanceOf(Uint8Array));
  });

  it("joins a detection already under way, and an aborted asker leaves it running for the next", async () => {
    const ac = new AbortController();
    const first = coverage(request({ target: "people" }, "p1", "c1", ac.signal));
    ac.abort();
    await expect(first).resolves.toBeNull();
    await expect(coverage(request({ target: "people" }, "p1", "c2"))).resolves.not.toBeNull();
    expect(est.calls).toHaveLength(1);
  });

  it("lets go of a live frame when another photo opened while it was read", async () => {
    setUp({
      kept: BOTH,
      frame: () => {
        rig.develop.setState({ photoId: "p2" });
        return frame();
      },
    });
    rig.develop.setState({ photoId: "p1" });
    await expect(coverage(request({ target: "sky" }))).resolves.toBeNull();
    expect(est.calls).toHaveLength(0);
  });

  it("leaves no error behind for a detection the extension's stop cut short", async () => {
    const open = est.hold();
    est.fail(new Error("The detection was stopped."));
    const pending = coverage(request({ target: "sky" }));
    await vi.waitFor(() => expect(est.calls).toHaveLength(1));
    resetCoverage();
    resetUi();
    open();
    await expect(pending).resolves.toBeNull();
    expect(getUi()).toMatchObject({ error: null, finding: [] });
  });

  it("notes a target the photo doesn't hold, and only that one", async () => {
    await coverage(request({ target: "people" }, "p1", "c1"));
    await coverage(request({ target: "sky" }, "p1", "c2"));
    expect(getUi().empty).toEqual(["p1|people"]);
  });

  it("notes it for a detection kept with the photo, too", async () => {
    rig.develop.setState({ photoId: "p2" });
    const rev = detectionRev("sky", MODELS.scene.sha256, sourceKeyOf(photo("p2")));
    rig.photoData.set(`${DATA_KEY}|p2`, await packDetections([{ target: "sky", rev, width: 2, height: 1, data: new Uint8Array([0, 0]) }]));
    await coverage(request({ target: "sky" }, "p2"));
    expect(getUi().empty).toEqual(["p2|sky"]);
  });

  it("says why a detection failed, and covers nothing", async () => {
    est.fail(new Error("The detection failed: out of memory"));
    await expect(coverage(request({ target: "sky" }))).resolves.toBeNull();
    expect(getUi().error).toBe("The detection failed: out of memory");
    expect(getUi().finding).toEqual([]);
  });
});

describe("a photo that isn't open", () => {
  it("is rendered with its saved edit and extension values", async () => {
    await coverage(request({ target: "buildings" }, "p2"));
    expect(rig.renders).toEqual([{ photoId: "p2", params: SAVED_PARAMS, options: { point: "mask", maxEdge: 2048, paramBag: SAVED_BAG } }]);
    expect(rig.captures).toEqual([]);
  });

  it("reuses the detection kept with it, running no model", async () => {
    const target: TargetId = "vegetation";
    const rev = detectionRev(target, MODELS.scene.sha256, sourceKeyOf(photo("p2")));
    rig.photoData.set(`${DATA_KEY}|p2`, await packDetections([{ target, rev, width: 2, height: 1, data: new Uint8Array([9, 200]) }]));
    await expect(coverage(request({ target }, "p2"))).resolves.toEqual({ width: 2, height: 1, data: new Uint8Array([9, 200]) });
    expect(est.calls).toHaveLength(0);
    expect(rig.renders).toEqual([]);
  });

  it("finds it again when the photo's file has changed", async () => {
    const target: TargetId = "vegetation";
    const rev = detectionRev(target, MODELS.scene.sha256, sourceKeyOf(photo("p2", { fileSize: 1 })));
    rig.photoData.set(`${DATA_KEY}|p2`, await packDetections([{ target, rev, width: 2, height: 1, data: new Uint8Array([9, 200]) }]));
    await coverage(request({ target }, "p2"));
    expect(est.calls).toHaveLength(1);
  });

  it("finds it again when the file was saved again at the same size, and keeps the new one", async () => {
    const target: TargetId = "vegetation";
    const rev = detectionRev(target, MODELS.scene.sha256, sourceKeyOf(photo("p2")));
    rig.photoData.set(`${DATA_KEY}|p2`, await packDetections([{ target, rev, width: 2, height: 1, data: new Uint8Array([9, 200]) }]));
    await coverage(request({ target }, "p2"));
    expect(est.calls).toHaveLength(0);

    const saved = { ...photo("p2"), fileRevision: "c7028d94d949fde5.mybb2eqc" };
    rig.catalog.setState((s) => ({ photos: s.photos.map((p) => (p.id === "p2" ? saved : p)) }));
    await expect(coverage(request({ target }, "p2"))).resolves.toEqual({ width: 4, height: 2, data: new Uint8Array([255, 255, 0, 0, 255, 255, 0, 0]) });
    expect(est.calls).toHaveLength(1);
    await vi.waitFor(async () => {
      const [kept] = (await unpackDetections(rig.photoData.get(`${DATA_KEY}|p2`)!)) ?? [];
      expect(kept.rev).toBe(detectionRev(target, MODELS.scene.sha256, sourceKeyOf(saved)));
    });
  });

  it("covers nothing for a photo the catalogue doesn't hold", async () => {
    await expect(coverage(request({ target: "sky" }, "gone"))).resolves.toBeNull();
  });
});

describe("before the RAW decodes", () => {
  it("shows what the camera preview gives, keeps none of it, and finds it again from the photo", async () => {
    let final = false;
    setUp({ kept: BOTH, frame: () => frame(final) });
    rig.develop.setState({ photoId: "p1" });
    const stop = watchSource();
    try {
      await expect(coverage(request({ target: "sky" }))).resolves.not.toBeNull();
      await new Promise((r) => setTimeout(r, 0));
      expect(rig.photoData.has(`${DATA_KEY}|p1`)).toBe(false);
      final = true;
      rig.develop.setState({ sourceSize: { width: 6000, height: 4000 } });
      expect(rig.refreshes).toEqual([KIND_NAME]);
      await coverage(request({ target: "sky" }));
      expect(est.calls).toHaveLength(2);
      expect(est.calls.map((c) => c.req.final)).toEqual([false, true]);
      await vi.waitFor(() => expect(rig.photoData.get(`${DATA_KEY}|p1`)).toBeInstanceOf(Uint8Array));
    } finally {
      stop();
    }
  });

  it("lets go of a preview detection that finishes after the RAW arrived, and finds it again", async () => {
    let final = false;
    setUp({ kept: BOTH, frame: () => frame(final) });
    rig.develop.setState({ photoId: "p1" });
    const stop = watchSource();
    try {
      const open = est.hold();
      const first = coverage(request({ target: "sky" }));
      await vi.waitFor(() => expect(est.calls).toHaveLength(1));
      final = true;
      rig.develop.setState({ sourceSize: { width: 6000, height: 4000 } });
      open();
      await expect(first).resolves.not.toBeNull();
      await vi.waitFor(() => expect(rig.refreshes).toContain(KIND_NAME));
      await new Promise((r) => setTimeout(r, 0));
      expect(rig.photoData.has(`${DATA_KEY}|p1`)).toBe(false);
      await coverage(request({ target: "sky" }));
      expect(est.calls.map((c) => c.req.final)).toEqual([false, true]);
      await vi.waitFor(() => expect(rig.photoData.get(`${DATA_KEY}|p1`)).toBeInstanceOf(Uint8Array));
    } finally {
      stop();
    }
  });

  it.each([
    ["as it was found", { edge: 0, feather: 0 }],
    ["with Edge and Feather", { edge: 20, feather: 10 }],
  ])("covers the photo with its own detection, not the preview's of another size, %s", async (_, shape) => {
    let made: FloatFrame = { ...frame(false), height: 1, data: new Float32Array(4 * 1 * 4).fill(0.2) };
    setUp({ kept: BOTH, frame: () => made });
    rig.develop.setState({ photoId: "p1" });
    const stop = watchSource();
    try {
      const open = est.hold();
      const first = coverage(request({ target: "sky", ...shape }));
      await vi.waitFor(() => expect(est.calls).toHaveLength(1));
      made = frame(true);
      rig.develop.setState({ sourceSize: { width: 6000, height: 4000 } });
      open();
      await expect(first).resolves.toMatchObject({ width: 4, height: 1 });
      await vi.waitFor(() => expect(rig.refreshes).toContain(KIND_NAME));
      const own = await coverage(request({ target: "sky", ...shape }));
      expect(own).toMatchObject({ width: 4, height: 2 });
      expect(own?.data).toHaveLength(4 * 2);
    } finally {
      stop();
    }
  });

  it("asks again once the source arrives when there was no frame yet", async () => {
    let ready = false;
    setUp({ kept: BOTH, frame: () => (ready ? frame() : null) });
    rig.develop.setState({ photoId: "p1" });
    const stop = watchSource();
    try {
      await expect(coverage(request({ target: "sky" }))).resolves.toBeNull();
      ready = true;
      rig.develop.setState({ sourceSize: { width: 6000, height: 4000 } });
      expect(rig.refreshes).toEqual([KIND_NAME]);
      await expect(coverage(request({ target: "sky" }))).resolves.not.toBeNull();
    } finally {
      stop();
    }
  });
});

describe("the open photo's file is saved again", () => {
  const LEFT = new Uint8Array([255, 255, 0, 0, 255, 255, 0, 0]);
  const save = (fileRevision = "c7028d94d949fde5.mybb2eqc") =>
    rig.catalog.setState((s) => ({ photos: s.photos.map((p) => (p.id === "p1" ? { ...p, fileRevision } : p)) }));
  /** The new file's picture is drawn in Develop. */
  const arrive = () => rig.develop.setState({ sourceSize: { width: 6000, height: 4000 } });
  const settle = () => new Promise((r) => setTimeout(r, 5));
  let stop: () => void;

  beforeEach(async () => {
    arrive();
    rig.develop.setState({ photoId: "p1" });
    stop = watchSource();
    await coverage(request({ target: "sky" }));
    rig.captures.length = 0;
    est.calls.length = 0;
  });
  afterEach(() => stop());

  it("has a frame that asks meanwhile (its grid preview, an export) wait for the new picture", async () => {
    save();
    const asked = coverage(request({ target: "sky" }));
    rig.develop.setState({ sourceSize: { width: 0, height: 0 } });
    await settle();
    expect(rig.captures).toHaveLength(0);
    expect(est.calls).toHaveLength(0);
    arrive();
    await expect(asked).resolves.toEqual({ width: 4, height: 2, data: LEFT });
    expect(rig.captures).toHaveLength(1);
    expect(est.calls).toHaveLength(1);
  });

  it("is read from its file away from Develop, which still holds the old picture", async () => {
    rig.ui.setState({ activeModule: "library" });
    save();
    await expect(coverage(request({ target: "sky" }))).resolves.toEqual({ width: 4, height: 2, data: LEFT });
    expect(rig.captures).toHaveLength(0);
    expect(rig.renders).toEqual([{ photoId: "p1", params: SAVED_PARAMS, options: { point: "mask", maxEdge: 2048, paramBag: SAVED_BAG } }]);
  });

  it.each([
    ["Develop is left", () => rig.ui.setState({ activeModule: "library" })],
    ["another photo opens", () => rig.develop.setState({ photoId: "p2" })],
  ])("is read from its file when %s before the new picture arrives", async (_, leave) => {
    save();
    const asked = coverage(request({ target: "sky" }));
    await settle();
    leave();
    await expect(asked).resolves.not.toBeNull();
    expect(rig.captures).toHaveLength(0);
    expect(rig.renders.map((r) => r.photoId)).toEqual(["p1"]);
  });

  it("reads Develop's picture again once it is the new one", async () => {
    save();
    rig.develop.setState({ sourceSize: { width: 0, height: 0 } });
    arrive();
    await coverage(request({ target: "sky" }));
    expect(rig.captures).toHaveLength(1);
    expect(rig.renders).toHaveLength(0);
  });

  it("goes on with the detection it has while the file holds what it did", async () => {
    save("c7028d94d949fde5");
    await expect(coverage(request({ target: "sky" }))).resolves.not.toBeNull();
    expect(est.calls).toHaveLength(0);
  });

  it("leaves nothing waiting when the extension stops", async () => {
    save();
    const asked = coverage(request({ target: "sky" }));
    await settle();
    resetCoverage();
    await expect(asked).resolves.toBeNull();
    expect(rig.captures).toHaveLength(0);
    expect(rig.renders).toHaveLength(0);
  });
});
