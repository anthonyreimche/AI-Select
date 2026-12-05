// AI Select, a Safelight extension (GPL-3.0-or-later).
// A model's worker: ONNX Runtime Web (MIT) on WebAssembly, loaded from the
// copy this extension ships in dist/ort, so a photo is read off the window's
// thread and on any computer, GPU or not. Built inline into the bundle, so it
// starts wherever the extension does. A runtime that fails to start can't be
// started again in the same worker, so a failed init is final: the window
// ends this worker and starts another (estimator.ts). Sky Replacement's
// worker, holding either of this extension's two models.

import type * as Ort from "onnxruntime-web";
import { Detector } from "./detector";
import type { ModelRun } from "./preprocess";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

let detector: Detector | null = null;

const reply = (message: WorkerReply, transfer: Transferable[] = []) => postMessage(message, { transfer });
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function open(request: Extract<WorkerRequest, { kind: "init" }>): Promise<void> {
  const ort = (await import(/* @vite-ignore */ request.ortUrl)) as typeof Ort;
  ort.env.wasm.wasmPaths = request.wasmBase;
  ort.env.wasm.proxy = false;
  ort.env.wasm.numThreads = request.threads;
  ort.env.wasm.initTimeout = request.initTimeoutMs;
  const session = await ort.InferenceSession.create(new Uint8Array(request.bytes), { executionProviders: ["wasm"] });
  const [input] = session.inputNames;
  const [output] = session.outputNames;
  const run: ModelRun = async (data) => {
    const size = Math.round(Math.sqrt(data.length / 3));
    const out = (await session.run({ [input]: new ort.Tensor("float32", data, [1, 3, size, size]) }))[output];
    return { output: out.data as Float32Array, planes: out.dims[1] };
  };
  detector = new Detector(request.model, run);
}

async function detect(request: Extract<WorkerRequest, { kind: "run" }>): Promise<void> {
  if (!detector) throw new Error("the model isn't loaded");
  const found = await detector.detect(request);
  reply({ kind: "detection", id: request.id, width: found.width, height: found.height, data: found.data }, [found.data.buffer]);
}

onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.kind === "init") {
    open(request).then(
      () => reply({ kind: "ready" }),
      (e) => reply({ kind: "error", message: reason(e) }),
    );
  } else {
    detect(request).catch((e) => reply({ kind: "error", id: request.id, message: reason(e) }));
  }
};
