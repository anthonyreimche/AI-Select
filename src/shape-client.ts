// AI Select, a Safelight extension (GPL-3.0-or-later).
// Fuzzy Select's fill client: Edge and Feather in a worker of their own, so a
// slider's release never waits behind a model; inline where there is no Worker.

import { shapeCoverage, type Raster } from "./shape";
import type { ShapeJob, ShapeReply } from "./shape-job";
import ShapeWorker from "./shape-worker?worker&inline";
import type { AiValues } from "./targets";

type Shape = Pick<AiValues, "edge" | "feather">;

let nextId = 1;

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The coverage was stopped.", "AbortError");
}

function shapeInline(detection: Raster, values: Shape, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    queueMicrotask(() => {
      if (signal.aborted) return reject(abortError(signal));
      try {
        const coverage = shapeCoverage(detection, values);
        if (signal.aborted) return reject(abortError(signal));
        resolve(coverage);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** Applies Edge and Feather to a copy of `detection` in a worker of its own. */
export function shapeInWorker(detection: Raster, values: Shape, signal: AbortSignal): Promise<Uint8Array> {
  if (signal.aborted) return Promise.reject(abortError(signal));
  if (typeof Worker === "undefined") return shapeInline(detection, values, signal);

  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new ShapeWorker({ name: "AI Select edge" });
    } catch {
      shapeInline(detection, values, signal).then(resolve, reject);
      return;
    }
    const id = nextId++;
    const finish = () => {
      signal.removeEventListener("abort", onAbort);
      worker.terminate();
    };
    const onAbort = () => {
      finish();
      reject(abortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<ShapeReply>) => {
      if (data.id !== id) return;
      finish();
      if ("coverage" in data) resolve(data.coverage);
      else reject(new Error(data.error));
    };
    worker.onerror = (e) => {
      e.preventDefault();
      finish();
      reject(new Error(e.message || "the edge worker failed"));
    };
    const data = detection.data.slice();
    const job: ShapeJob = { id, width: detection.width, height: detection.height, data, values: { edge: values.edge, feather: values.feather } };
    worker.postMessage(job, { transfer: [data.buffer] });
  });
}
