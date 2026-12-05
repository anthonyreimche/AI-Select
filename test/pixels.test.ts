// The models read 8-bit sRGB: the mask frame's linear colour encoded, clipped.

import { describe, expect, it } from "vitest";
import { srgbPixels } from "../src/pixels";

describe("srgbPixels", () => {
  it("encodes linear values with sRGB's curve and opaque alpha", () => {
    const frame = { width: 4, height: 1, data: new Float32Array([0, 0.0031308, 0.18, 1, 0.5, 0.2140411, 1, 1, -0.5, 2, Number.NaN, 0, 1, 0, 0, 1]) };
    const px = srgbPixels(frame);
    expect([...px.data.slice(0, 4)]).toEqual([0, 10, 118, 255]);
    expect([...px.data.slice(4, 8)]).toEqual([188, 128, 255, 255]);
    expect([...px.data.slice(8, 12)]).toEqual([0, 255, 0, 255]);
    expect(px.width).toBe(4);
    expect(px.height).toBe(1);
  });
});
