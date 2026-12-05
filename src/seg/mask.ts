// AI Select, a Safelight extension (GPL-3.0-or-later).
// The maths a detection is made with, taken from Sky Replacement (same
// licence): the model's answer read as class shares, resampled, and its edges
// pulled onto the photo's own by a guided filter with the photo's colour as
// the guide. Detections are 0 to 1 per texel, rows from the top of the source.

/** The longest edge the model's answer is put together at. */
export const MAX_MASK_EDGE = 1024;

export function maskSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_MASK_EDGE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The share of each group of classes in each pixel of the model's answer:
 *  `classes` planes of `plane` logits each, softmaxed over every class. A
 *  group's share is the sum of its classes' shares. */
export function groupShares(logits: ArrayLike<number>, classes: number, plane: number, groups: readonly (readonly number[])[]): Float32Array[] {
  // The logits lie class by class, so each loop runs along a class's plane,
  // in memory order. A class more than SKIP below the pixel's leader adds
  // under 2e-9 to the sum: its exp is left out.
  const SKIP = 20;
  const max = new Float32Array(plane).fill(-Infinity);
  for (let c = 0; c < classes; c++) {
    const o = c * plane;
    for (let i = 0; i < plane; i++) if (logits[o + i] > max[i]) max[i] = logits[o + i];
  }
  const add = (into: Float32Array, c: number) => {
    const o = c * plane;
    for (let i = 0; i < plane; i++) {
      const d = logits[o + i] - max[i];
      if (d > -SKIP) into[i] += Math.exp(d);
    }
  };
  const sum = new Float32Array(plane);
  for (let c = 0; c < classes; c++) add(sum, c);
  return groups.map((group) => {
    const share = new Float32Array(plane);
    for (const c of group) if (c < classes) add(share, c);
    for (let i = 0; i < plane; i++) share[i] = Math.min(1, share[i] / sum[i]);
    return share;
  });
}

/** `data` (`width` × `height`) resampled to `w` × `h`, bilinear, texel centres aligned. */
export function resample(data: Float32Array, width: number, height: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const sx = width / w;
  const sy = height / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(width - 1, x0 + 1);
      const tx = fx - x0;
      const a = data[y0 * width + x0] * (1 - tx) + data[y0 * width + x1] * tx;
      const b = data[y1 * width + x0] * (1 - tx) + data[y1 * width + x1] * tx;
      out[y * w + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

/** The mean of `data` over the (2r+1)² box around each texel, the box cut at
 *  the frame's edges. */
function boxMean(data: Float32Array, w: number, h: number, r: number): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** He, Sun and Tang's guided filter with a colour guide (three planes): `p`
 *  smoothed where the guide is flat and its edges moved onto the guide's. An
 *  edge between two colours of the same brightness, gold stone against a pale
 *  sky, is found as well as one between light and dark. */
export function guidedFilterRgb(guide: readonly Float32Array[], p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h;
  const [I0, I1, I2] = guide;
  const product = (a: Float32Array, b: Float32Array) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = a[i] * b[i];
    return out;
  };
  const mean = (d: Float32Array) => boxMean(d, w, h, r);
  const m = [mean(I0), mean(I1), mean(I2)];
  const mp = mean(p);
  const cov = [mean(product(I0, p)), mean(product(I1, p)), mean(product(I2, p))];
  const v00 = mean(product(I0, I0));
  const v01 = mean(product(I0, I1));
  const v02 = mean(product(I0, I2));
  const v11 = mean(product(I1, I1));
  const v12 = mean(product(I1, I2));
  const v22 = mean(product(I2, I2));
  const a = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c0 = cov[0][i] - m[0][i] * mp[i];
    const c1 = cov[1][i] - m[1][i] * mp[i];
    const c2 = cov[2][i] - m[2][i] * mp[i];
    // The guide's covariance in the window, regularized, inverted by its adjugate.
    const s00 = v00[i] - m[0][i] * m[0][i] + eps;
    const s01 = v01[i] - m[0][i] * m[1][i];
    const s02 = v02[i] - m[0][i] * m[2][i];
    const s11 = v11[i] - m[1][i] * m[1][i] + eps;
    const s12 = v12[i] - m[1][i] * m[2][i];
    const s22 = v22[i] - m[2][i] * m[2][i] + eps;
    const i00 = s11 * s22 - s12 * s12;
    const i01 = s02 * s12 - s01 * s22;
    const i02 = s01 * s12 - s02 * s11;
    const i11 = s00 * s22 - s02 * s02;
    const i12 = s01 * s02 - s00 * s12;
    const i22 = s00 * s11 - s01 * s01;
    const det = s00 * i00 + s01 * i01 + s02 * i02;
    const a0 = (i00 * c0 + i01 * c1 + i02 * c2) / det;
    const a1 = (i01 * c0 + i11 * c1 + i12 * c2) / det;
    const a2 = (i02 * c0 + i12 * c1 + i22 * c2) / det;
    a[0][i] = a0;
    a[1][i] = a1;
    a[2][i] = a2;
    b[i] = mp[i] - a0 * m[0][i] - a1 * m[1][i] - a2 * m[2][i];
  }
  const ma = a.map(mean);
  const mb = mean(b);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = ma[0][i] * I0[i] + ma[1][i] * I1[i] + ma[2][i] * I2[i] + mb[i];
  return q;
}

/** 8-bit RGBA rows as three planes, 0 to 1, for a colour guide. */
export function rgbPlanes(rgba: ArrayLike<number>, n: number): Float32Array[] {
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) planes[c][i] = rgba[4 * i + c] / 255;
  return planes;
}

/** The largest value within `r` texels (a square), each texel. */
export function dilate(data: Float32Array, w: number, h: number, r: number): Float32Array {
  const rows = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) m = Math.max(m, data[y * w + k]);
      rows[y * w + x] = m;
    }
  }
  const out = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) m = Math.max(m, rows[k * w + x]);
      out[y * w + x] = m;
    }
  }
  return out;
}

/** The guided filter's radius, in mask texels, and its regularisation. */
export const GUIDE_RADIUS = 6;
export const GUIDE_EPS = 4e-4;

/** A share at the photo's size (`pixels`, 8-bit RGBA, `width` × `height`),
 *  brought up from the size it was found at and its edges pulled onto the
 *  photo's by its colour. The guide's radius grows with the photo, so the
 *  edge is followed as far, measured on the photo, at any size. */
export function refineShare(
  share: Float32Array,
  shareWidth: number,
  shareHeight: number,
  pixels: { data: ArrayLike<number>; width: number; height: number },
): Float32Array {
  const { width, height } = pixels;
  const up = shareWidth === width && shareHeight === height ? share : resample(share, shareWidth, shareHeight, width, height);
  const guide = rgbPlanes(pixels.data, width * height);
  const radius = Math.max(1, Math.round((GUIDE_RADIUS * Math.max(width, height)) / MAX_MASK_EDGE));
  return guidedFilterRgb(guide, up, width, height, radius, GUIDE_EPS).map((v) => Math.min(1, Math.max(0, v)));
}
