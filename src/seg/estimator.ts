// AI Select, a Safelight extension (GPL-3.0-or-later).
// Finding a target in a photo with its model, in the model's worker. Sky
// Replacement's estimator, one for each model.
//
// The worker starts when a detection is asked for, is handed the model (which
// the window lets go of) and ends after a minute without work, so the model's
// memory is held only while detections come. A worker that doesn't start, or
// a detection that doesn't finish, in its time is ended; a worker that won't
// start with several threads is replaced by one with a single thread.

import { api } from "../rt";
import type { Raster } from "../shape";
import type { ModelId } from "../targets";
import type { DetectRequest } from "./detector";
import ModelWorker from "./model-worker?worker&inline";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

/** Threads for the model: a few, leaving a core for the window, where the
 *  page may share memory between them. */
export function modelThreads(): number {
  if (typeof crossOriginIsolated === "undefined" || !crossOriginIsolated) return 1;
  return Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
}

export interface EstimatorTimes {
  /** How long the runtime may take to start. */
  initMs: number;
  /** How long one detection may take. */
  runMs: number;
  /** How long the worker is kept without work. */
  idleMs: number;
}

export const ESTIMATOR_TIMES: EstimatorTimes = { initMs: 60_000, runMs: 180_000, idleMs: 60_000 };

export interface WorkerEstimatorOptions {
  model: ModelId;
  /** Reads the model's bytes, each time a worker starts. */
  loadModel: () => Promise<ArrayBuffer>;
  threads?: number;
  open?: () => Worker;
  times?: EstimatorTimes;
}

const failure = (message: string) => new Error(message);

export class WorkerEstimator {
  private worker: Worker | null = null;
  private starting: Promise<Worker> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | null = null;
  private next = 1;
  /** Ends the detection under way, if any. */
  private cancelRun: (() => void) | null = null;
  private disposed = false;
  private readonly open: () => Worker;
  private readonly times: EstimatorTimes;
  private readonly title: string;

  constructor(private readonly options: WorkerEstimatorOptions) {
    this.title = `The ${options.model} model`;
    this.open = options.open ?? (() => new ModelWorker({ name: `AI Select ${options.model} model` }));
    this.times = options.times ?? ESTIMATOR_TIMES;
  }

  /** A worker with the model loaded, `threads` threads, or the reason it
   *  couldn't start; a failed one is ended. */
  private async startWith(threads: number): Promise<Worker> {
    const bytes = await this.options.loadModel();
    const worker = this.open();
    // The runtime ships in dist/ort (scripts/copy-runtime.mjs); its binary
    // and threaded glue are found beside its module.
    const ortUrl = api.assetUrl("dist/ort/ort.wasm.min.mjs");
    const request: WorkerRequest = {
      kind: "init",
      model: this.options.model,
      ortUrl,
      wasmBase: new URL(".", ortUrl).href,
      threads,
      initTimeoutMs: this.times.initMs,
      bytes,
    };
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(failure(`${this.title} took too long to load.`)), this.times.initMs + 5_000);
        worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          clearTimeout(timer);
          if (data.kind === "ready") resolve();
          else reject(failure(`${this.title} wouldn't load: ${data.kind === "error" ? data.message : "no answer"}`));
        };
        worker.onerror = (e) => {
          clearTimeout(timer);
          reject(failure(`${this.title}'s worker stopped: ${e.message || "unknown error"}`));
        };
        worker.postMessage(request, [bytes]);
      });
      return worker;
    } catch (e) {
      worker.terminate();
      throw e;
    }
  }

  private ready(): Promise<Worker> {
    if (this.worker) return Promise.resolve(this.worker);
    const threads = this.options.threads ?? modelThreads();
    this.starting ??= this.startWith(threads)
      .catch((e: unknown) => (threads > 1 ? this.startWith(1) : Promise.reject(e)))
      .then((w) => (this.worker = w))
      .finally(() => (this.starting = null));
    return this.starting;
  }

  private run(worker: Worker, req: DetectRequest): Promise<Raster> {
    const id = this.next++;
    const rgba = req.rgba.slice();
    return new Promise<Raster>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.stop();
        reject(failure("The detection took too long and was stopped."));
      }, this.times.runMs);
      this.cancelRun = () => {
        clearTimeout(timer);
        reject(failure("The detection was stopped."));
      };
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.kind === "ready" || data.id !== id) return;
        clearTimeout(timer);
        if (data.kind === "detection") resolve({ width: data.width, height: data.height, data: data.data });
        else reject(failure(`The detection failed: ${data.message}`));
      };
      worker.onerror = (e) => {
        clearTimeout(timer);
        this.stop();
        reject(failure(`${this.title}'s worker stopped: ${e.message || "unknown error"}`));
      };
      const request: WorkerRequest = { kind: "run", id, key: req.key, final: req.final, target: req.target, rgba, width: req.width, height: req.height };
      worker.postMessage(request, [rgba.buffer]);
    });
  }

  /** Finds `req.target` in the photo, one detection at a time. */
  detect(req: DetectRequest): Promise<Raster> {
    const job = this.queue.then(async () => {
      if (this.idle) clearTimeout(this.idle);
      try {
        return await this.run(await this.ready(), req);
      } finally {
        this.cancelRun = null;
        if (!this.disposed) this.idle = setTimeout(() => this.stop(), this.times.idleMs);
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  private stop(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  /** Ends the worker and the detection under way, which rejects at once. */
  dispose(): void {
    this.disposed = true;
    if (this.idle) clearTimeout(this.idle);
    this.cancelRun?.();
    this.stop();
  }
}
