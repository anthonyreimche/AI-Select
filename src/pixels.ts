// AI Select, a Safelight extension (GPL-3.0-or-later).
// The photo as the models read it: the colour the mask components compare
// (a "mask" float frame, scene-linear Rec.709) encoded as 8-bit sRGB.

import type { FloatFrame } from "./safelight";

export interface Pixels {
  /** 8-bit RGBA rows from the top. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const STEPS = 4096;
let table: Uint8ClampedArray | null = null;

/** sRGB's encoding of linear values 0 to 1, in STEPS steps. */
function encoding(): Uint8ClampedArray {
  if (table) return table;
  table = new Uint8ClampedArray(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) {
    const v = i / STEPS;
    table[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  }
  return table;
}

/** A float frame as 8-bit sRGB; values past 0 and 1 are clipped. */
export function srgbPixels(frame: Pick<FloatFrame, "data" | "width" | "height">): Pixels {
  const lut = encoding();
  const n = frame.width * frame.height;
  const data = new Uint8ClampedArray(4 * n);
  const src = frame.data;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      const v = src[4 * i + c];
      data[4 * i + c] = lut[v > 0 ? (v < 1 ? Math.round(v * STEPS) : STEPS) : 0];
    }
    data[4 * i + 3] = 255;
  }
  return { data, width: frame.width, height: frame.height };
}
