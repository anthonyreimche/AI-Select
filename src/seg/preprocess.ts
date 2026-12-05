// AI Select, a Safelight extension (GPL-3.0-or-later).
// What the models take and what is made of their answers.
//
// The scene model (PP-MobileSeg-Base) reads an RGB image of exactly 512 × 512,
// normalized by ImageNet's mean and spread, and answers 150 ADE20K class
// logits per pixel. As Sky Replacement does (this is its code, generalized to
// any group of classes), a pass over the whole photo stretched to the square
// gives the scene, and overlapping 512 px tiles at the mask's size see small
// things whole; a tile alone lacks the photo's context, so it may not call a
// group further than a little past where the whole-photo pass does.
//
// The subject model (U2-Netp) reads an RGB image of 320 × 320, scaled by its
// brightest value and then normalized as above, and answers how likely each
// pixel is to belong to the main subject; its answer is stretched to fill 0 to
// 1, as rembg reads it.

import { dilate, groupShares, maskSize, resample } from "./mask";

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

export const SCENE_SIZE = 512;
export const SUBJECT_SIZE = 320;

/** One run of a model: its input tensor (3 planes of size²) in, its output
 *  (`planes` planes of size²) out. */
export type ModelRun = (input: Float32Array) => Promise<{ output: ArrayLike<number>; planes: number }>;

/** What a model found, at the mask's size: one share per plane asked for, and
 *  the photo at that size (8-bit RGBA), the guide its edges are refined by. */
export interface RawShares {
  width: number;
  height: number;
  shares: Float32Array[];
  guide: Uint8ClampedArray;
}

/** 8-bit RGBA stretched to a `size` square and laid out as a model's input
 *  tensor: three planes, divided by `scale`, then normalized. */
export function modelInput(rgba: ArrayLike<number>, width: number, height: number, size: number, scale = 255): Float32Array {
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  const channel = new Float32Array(width * height);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < width * height; i++) channel[i] = rgba[4 * i + c] / scale;
    const resized = resample(channel, width, height, size, size);
    for (let i = 0; i < plane; i++) data[c * plane + i] = (resized[i] - MEAN[c]) / STD[c];
  }
  return data;
}

/** 8-bit RGBA brought to `w` × `h` (each channel resampled). */
export function resizeRgba(rgba: ArrayLike<number>, width: number, height: number, w: number, h: number): Uint8ClampedArray {
  if (w === width && h === height) return Uint8ClampedArray.from(rgba);
  const out = new Uint8ClampedArray(4 * w * h);
  const channel = new Float32Array(width * height);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < width * height; i++) channel[i] = rgba[4 * i + c];
    const r = resample(channel, width, height, w, h);
    for (let i = 0; i < w * h; i++) out[4 * i + c] = r[i];
  }
  return out;
}

/** Where tiles start along a side `length` long: one tile when it fits,
 *  else evenly from one end to the other, overlapping by half or more. */
export function tilePositions(length: number, size = SCENE_SIZE): number[] {
  if (length <= size) return [0];
  const n = Math.ceil((length - size) / (size / 2)) + 1;
  return Array.from({ length: n }, (_, i) => Math.round((i * (length - size)) / (n - 1)));
}

/** The scene model's input for the tile at (x0, y0) of an image `w` × `h`;
 *  past the image's edge its last row or column repeats. */
function tileInput(rgba: ArrayLike<number>, w: number, h: number, x0: number, y0: number): Float32Array {
  const plane = SCENE_SIZE * SCENE_SIZE;
  const data = new Float32Array(3 * plane);
  for (let y = 0; y < SCENE_SIZE; y++) {
    const sy = Math.min(h - 1, y0 + y);
    for (let x = 0; x < SCENE_SIZE; x++) {
      const o = 4 * (sy * w + Math.min(w - 1, x0 + x));
      for (let c = 0; c < 3; c++) data[c * plane + y * SCENE_SIZE + x] = (rgba[o + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return data;
}

/** A tile's weight at `d` texels from its nearest edge: low at the edge,
 *  where the model sees least around a pixel, full a little way in. */
const tileWeight = (d: number) => Math.max(0.05, Math.min(1, (d + 1) / 64));

/** How far past the whole-photo pass a tile may call a group, as a share of
 *  the model's square. */
export const TILE_REACH = 0.024;

/** The share of each of `groups` (lists of ADE20K classes) in a `width` ×
 *  `height` photo (8-bit RGBA), at the mask's size. */
export async function detectScene(
  run: ModelRun,
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  groups: readonly (readonly number[])[],
): Promise<RawShares> {
  const { width: W, height: H } = maskSize(width, height);
  const px = resizeRgba(rgba, width, height, W, H);
  const plane = SCENE_SIZE * SCENE_SIZE;

  const whole = await run(modelInput(px, W, H, SCENE_SIZE));
  const g = groupShares(whole.output, whole.planes, plane, groups);
  const wholeShares = g.map((s) => resample(s, SCENE_SIZE, SCENE_SIZE, W, H));
  if (W <= SCENE_SIZE && H <= SCENE_SIZE) return { width: W, height: H, shares: wholeShares, guide: px };

  const sums = groups.map(() => new Float32Array(W * H));
  const weights = new Float32Array(W * H);
  for (const y0 of tilePositions(H)) {
    for (const x0 of tilePositions(W)) {
      const out = await run(tileInput(px, W, H, x0, y0));
      const t = groupShares(out.output, out.planes, plane, groups);
      for (let y = 0; y < SCENE_SIZE && y0 + y < H; y++) {
        const wy = tileWeight(Math.min(y, SCENE_SIZE - 1 - y));
        for (let x = 0; x < SCENE_SIZE && x0 + x < W; x++) {
          const wt = wy * tileWeight(Math.min(x, SCENE_SIZE - 1 - x));
          const i = (y0 + y) * W + x0 + x;
          for (let k = 0; k < groups.length; k++) sums[k][i] += wt * t[k][y * SCENE_SIZE + x];
          weights[i] += wt;
        }
      }
    }
  }
  // Widened at the model's own size, before it is brought to the mask's.
  const reach = Math.max(1, Math.round(TILE_REACH * SCENE_SIZE));
  const shares = sums.map((sum, k) => {
    const cap = resample(dilate(g[k], SCENE_SIZE, SCENE_SIZE, reach), SCENE_SIZE, SCENE_SIZE, W, H);
    for (let i = 0; i < W * H; i++) sum[i] = Math.min(sum[i] / weights[i], cap[i]);
    return sum;
  });
  return { width: W, height: H, shares, guide: px };
}

/** The largest of the red, green and blue values, at least 1. */
function brightest(rgba: ArrayLike<number>, n: number): number {
  let max = 1;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) if (rgba[4 * i + c] > max) max = rgba[4 * i + c];
  return max;
}

/** `data` stretched so its smallest value is 0 and its largest 1; all 0 when
 *  it is flat. */
export function stretch(data: ArrayLike<number>): Float32Array {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < data.length; i++) {
    if (data[i] < lo) lo = data[i];
    if (data[i] > hi) hi = data[i];
  }
  const out = new Float32Array(data.length);
  const span = hi - lo;
  if (!(span > 1e-6)) return out;
  for (let i = 0; i < data.length; i++) out[i] = (data[i] - lo) / span;
  return out;
}

/** How likely each pixel of a `width` × `height` photo (8-bit RGBA) is to be
 *  its main subject, at the mask's size. */
export async function detectSubject(run: ModelRun, rgba: ArrayLike<number>, width: number, height: number): Promise<RawShares> {
  const { width: W, height: H } = maskSize(width, height);
  const px = resizeRgba(rgba, width, height, W, H);
  const out = await run(modelInput(px, W, H, SUBJECT_SIZE, brightest(px, W * H)));
  const first = Float32Array.from({ length: SUBJECT_SIZE * SUBJECT_SIZE }, (_, i) => out.output[i]);
  return { width: W, height: H, shares: [resample(stretch(first), SUBJECT_SIZE, SUBJECT_SIZE, W, H)], guide: px };
}
