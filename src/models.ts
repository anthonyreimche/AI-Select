// AI Select, a Safelight extension (GPL-3.0-or-later).
// The two models, each downloaded once, the first time the person asks for
// it, from a fixed revision, checked against its SHA-256 and kept by Safelight
// (api.network.cachedFile), which checks it again each time it is read.
//
// The scene model is PP-MobileSeg-Base trained on ADE20K (PaddleSeg,
// Apache-2.0), the same file Sky Replacement uses. The subject model is
// U2-Netp (Xuebin Qin et al., Apache-2.0), as the rembg project publishes it.

import type { CachedFile, CachedFileSpec } from "./safelight";
import { api } from "./rt";
import type { ModelId } from "./targets";

export interface ModelSpec extends CachedFileSpec {
  bytes: number;
  /** The square the model reads, in pixels. */
  inputSize: number;
  /** How the panel names it while it downloads. */
  downloading: string;
}

export const MODELS: Record<ModelId, ModelSpec> = {
  scene: {
    url: "https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx/resolve/3d2263fef56e6e9ad46292c76df5bde354ff9261/pp-mobileseg-base.onnx",
    sha256: "7ce5e6dd5ca4496bab5b995dc14b6c5218d48f75c0abbb5c90093473614c033f",
    bytes: 24_139_151,
    name: "Scene model",
    inputSize: 512,
    downloading: "Downloading the scene model",
  },
  subject: {
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
    sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    bytes: 4_574_861,
    name: "Subject model",
    inputSize: 320,
    downloading: "Downloading the subject model",
  },
};

const files = new Map<ModelId, CachedFile>();

/** The model's kept file. */
export function modelFile(id: ModelId): CachedFile {
  let file = files.get(id);
  if (!file) {
    const { url, sha256, bytes, name } = MODELS[id];
    file = api.network.cachedFile({ url, sha256, bytes, name });
    files.set(id, file);
  }
  return file;
}

export function forgetModelFiles(): void {
  files.clear();
}

/** About how large the model is, for a tooltip: "24 MB". */
export const sizeText = (id: ModelId): string => {
  const mb = MODELS[id].bytes / 1e6;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
};
