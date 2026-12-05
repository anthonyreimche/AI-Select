// AI Select, a Safelight extension (GPL-3.0-or-later).
// A detection as the model's worker makes it: the model's answer for the photo
// (kept for the last few photos, so choosing another target of the same model
// runs no model again), the target's share taken from it, refined against the
// photo at the model's 1024 px as Sky Replacement does, and brought up to the
// size asked for. Refining at 2048 px would cost four times the memory (some
// 400 MB of planes) for an edge the mask raster blurs anyway.

import type { Raster } from "../shape";
import { SCENE_TARGETS, type ModelId, type TargetId } from "../targets";
import { refineShare, resample } from "./mask";
import { detectScene, detectSubject, type ModelRun, type RawShares } from "./preprocess";

/** How many photos' answers are kept. */
const KEPT = 2;

export interface DetectRequest {
  /** What the photo's source is: an answer is reused for the same key. */
  key: string;
  /** False for a frame drawn from the camera preview, before the RAW decodes:
   *  the photo's own frame later is another answer. */
  final: boolean;
  target: TargetId;
  /** 8-bit RGBA rows from the top, at the size the detection is made. */
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

export class Detector {
  private readonly kept: { key: string; raw: RawShares }[] = [];

  constructor(
    private readonly model: ModelId,
    private readonly run: ModelRun,
  ) {}

  private async answer(req: DetectRequest): Promise<RawShares> {
    const sizeKey = `${req.key}|${req.width}x${req.height}|${req.final ? "final" : "preview"}`;
    const hit = this.kept.find((k) => k.key === sizeKey);
    if (hit) return hit.raw;
    const raw =
      this.model === "scene"
        ? await detectScene(this.run, req.rgba, req.width, req.height, SCENE_TARGETS.map((t) => t.classes))
        : await detectSubject(this.run, req.rgba, req.width, req.height);
    this.kept.unshift({ key: sizeKey, raw });
    this.kept.length = Math.min(this.kept.length, KEPT);
    return raw;
  }

  async detect(req: DetectRequest): Promise<Raster> {
    const raw = await this.answer(req);
    const index = this.model === "scene" ? SCENE_TARGETS.findIndex((t) => t.id === req.target) : 0;
    if (index < 0) throw new Error(`the ${this.model} model doesn't find ${req.target}`);
    const refined = refineShare(raw.shares[index], raw.width, raw.height, { data: raw.guide, width: raw.width, height: raw.height });
    const fine = raw.width === req.width && raw.height === req.height ? refined : resample(refined, raw.width, raw.height, req.width, req.height);
    const data = new Uint8Array(fine.length);
    for (let i = 0; i < fine.length; i++) data[i] = Math.round(fine[i] * 255);
    return { width: req.width, height: req.height, data };
  }
}
