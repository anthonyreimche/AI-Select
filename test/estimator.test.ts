// @vitest-environment node
// A model's worker as the window drives it (Sky Replacement's estimator): started
// on demand with the model handed over, replaced by a single-thread one when
// several threads won't start, ended when it won't start or answer in time,
// and ended after a minute without work.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../safelight.json";
import { WorkerEstimator, type EstimatorTimes } from "../src/seg/estimator";
import type { DetectRequest } from "../src/seg/detector";
import { initRuntime } from "../src/rt";
import { fakeApi } from "./support/fake-api";
import type { WorkerReply, WorkerRequest } from "../src/seg/worker-protocol";

type Behaviour = (req: WorkerRequest, worker: FakeWorker) => void;

class FakeWorker {
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly requests: WorkerRequest[] = [];
  constructor(private readonly behave: Behaviour) {}
  postMessage(req: WorkerRequest): void {
    this.requests.push(req);
    this.behave(req, this);
  }
  answer(reply: WorkerReply): void {
    queueMicrotask(() => this.onmessage?.({ data: reply } as MessageEvent<WorkerReply>));
  }
  terminate(): void {
    this.terminated = true;
  }
}

const TIMES: EstimatorTimes = { initMs: 1_000, runMs: 2_000, idleMs: 60_000 };
const REQUEST: DetectRequest = { key: "p1|a.NEF|1|0", final: true, target: "sky", rgba: new Uint8ClampedArray(8 * 6 * 4), width: 8, height: 6 };

const works: Behaviour = (req, w) => {
  if (req.kind === "init") w.answer({ kind: "ready" });
  else w.answer({ kind: "detection", id: req.id, width: 2, height: 1, data: new Uint8Array([0, 255]) });
};

function estimator(behaviours: Behaviour[], threads = 4) {
  const workers: FakeWorker[] = [];
  const loads = vi.fn(async () => new ArrayBuffer(4));
  const est = new WorkerEstimator({
    model: "scene",
    loadModel: loads,
    threads,
    times: TIMES,
    open: () => {
      const w = new FakeWorker(behaviours[Math.min(workers.length, behaviours.length - 1)]);
      workers.push(w);
      return w as unknown as Worker;
    },
  });
  return { est, workers, loads };
}

afterEach(() => vi.useRealTimers());

beforeEach(() => initRuntime(fakeApi().api));

describe("the runtime's files", () => {
  it("are loaded from where Safelight serves the extension's own files", async () => {
    const { est, workers } = estimator([works]);
    await est.detect(REQUEST);
    const init = workers[0].requests[0];
    expect(init.kind === "init" && init.ortUrl).toBe(`app://bundle/__plugins__/ai-select/dist/ort/ort.wasm.min.mjs?v=${manifest.version}`);
    expect(init.kind === "init" && init.wasmBase).toBe("app://bundle/__plugins__/ai-select/dist/ort/");
    expect(init.kind === "init" && init.model).toBe("scene");
  });
});

describe("a model's worker", () => {
  it("starts on demand, hands the model over and reads the detection back", async () => {
    const { est, workers, loads } = estimator([works]);
    expect(workers).toHaveLength(0);
    await expect(est.detect(REQUEST)).resolves.toEqual({ width: 2, height: 1, data: new Uint8Array([0, 255]) });
    const init = workers[0].requests[0];
    expect(init.kind === "init" && init.threads).toBe(4);
    expect(init.kind === "init" && init.initTimeoutMs).toBe(TIMES.initMs);
    const run = workers[0].requests[1];
    expect(run).toMatchObject({ kind: "run", key: REQUEST.key, final: true, target: "sky", width: 8, height: 6 });
    expect(loads).toHaveBeenCalledTimes(1);
    await est.detect(REQUEST);
    expect(workers).toHaveLength(1);
  });

  it("ends a worker whose threads won't start and starts a single-thread one in its place", async () => {
    const fails: Behaviour = (req, w) => req.kind === "init" && w.answer({ kind: "error", message: "aborted" });
    const { est, workers, loads } = estimator([fails, works]);
    await est.detect(REQUEST);
    expect(workers[0].terminated).toBe(true);
    const init = workers[1].requests[0];
    expect(init.kind === "init" && init.threads).toBe(1);
    expect(loads).toHaveBeenCalledTimes(2);
  });

  it("gives up, ending the worker, when the runtime won't start in time", async () => {
    vi.useFakeTimers();
    const silent: Behaviour = () => undefined;
    const { est, workers } = estimator([silent], 1);
    const job = est.detect(REQUEST);
    const failed = expect(job).rejects.toThrow("The scene model took too long to load.");
    await vi.advanceTimersByTimeAsync(TIMES.initMs + 5_000);
    await failed;
    expect(workers[0].terminated).toBe(true);
  });

  it("stops a detection that doesn't finish in time, and the next one starts afresh", async () => {
    vi.useFakeTimers();
    const hangs: Behaviour = (req, w) => req.kind === "init" && w.answer({ kind: "ready" });
    const { est, workers } = estimator([hangs, works], 1);
    const job = est.detect(REQUEST);
    const failed = expect(job).rejects.toThrow(/took too long/);
    await vi.advanceTimersByTimeAsync(TIMES.runMs);
    await failed;
    expect(workers[0].terminated).toBe(true);
    await expect(est.detect(REQUEST)).resolves.toMatchObject({ width: 2 });
    expect(workers).toHaveLength(2);
  });

  it("says why a detection failed", async () => {
    const breaks: Behaviour = (req, w) =>
      req.kind === "init" ? w.answer({ kind: "ready" }) : w.answer({ kind: "error", id: req.id, message: "out of memory" });
    const { est } = estimator([breaks], 1);
    await expect(est.detect(REQUEST)).rejects.toThrow("The detection failed: out of memory");
  });

  it("lets go of a detection under way when it is disposed, without waiting for its time limit", async () => {
    const hangs: Behaviour = (req, w) => req.kind === "init" && w.answer({ kind: "ready" });
    const { est, workers } = estimator([hangs], 1);
    const job = est.detect(REQUEST);
    await vi.waitFor(() => expect(workers[0]?.requests).toHaveLength(2));
    est.dispose();
    const soon = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("still waiting")), 200));
    await expect(Promise.race([job, soon])).rejects.toThrow("The detection was stopped.");
    expect(workers[0].terminated).toBe(true);
  });

  it("ends the worker after a minute without work, letting go of the model", async () => {
    vi.useFakeTimers();
    const { est, workers } = estimator([works]);
    await est.detect(REQUEST);
    await vi.advanceTimersByTimeAsync(TIMES.idleMs - 1);
    expect(workers[0].terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminated).toBe(true);
  });
});
