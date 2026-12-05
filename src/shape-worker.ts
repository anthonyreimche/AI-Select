// AI Select, a Safelight extension (GPL-3.0-or-later).
// Edge and Feather off the window's thread, as Fuzzy Select fills.

import { shapeCoverage } from "./shape";
import type { ShapeJob, ShapeReply } from "./shape-job";

onmessage = ({ data }: MessageEvent<ShapeJob>) => {
  const { id, width, height, data: detection, values } = data;
  try {
    const coverage = shapeCoverage({ width, height, data: detection }, values);
    postMessage({ id, coverage } satisfies ShapeReply, { transfer: [coverage.buffer] });
  } catch (e) {
    postMessage({ id, error: e instanceof Error ? e.message : String(e) } satisfies ShapeReply);
  }
};
