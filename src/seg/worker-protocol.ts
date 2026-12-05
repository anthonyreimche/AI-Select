// AI Select, a Safelight extension (GPL-3.0-or-later).
// Messages between the window and a model's worker.

import type { ModelId, TargetId } from "../targets";

export type WorkerRequest =
  | { kind: "init"; model: ModelId; ortUrl: string; wasmBase: string; threads: number; initTimeoutMs: number; bytes: ArrayBuffer }
  | { kind: "run"; id: number; key: string; final: boolean; target: TargetId; rgba: Uint8ClampedArray; width: number; height: number };

export type WorkerReply =
  | { kind: "ready" }
  | { kind: "detection"; id: number; width: number; height: number; data: Uint8Array }
  | { kind: "error"; id?: number; message: string };
