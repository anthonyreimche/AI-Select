// AI Select, a Safelight extension (GPL-3.0-or-later).
// Messages between the window and the worker that applies Edge and Feather.

import type { AiValues } from "./targets";

export interface ShapeJob {
  id: number;
  width: number;
  height: number;
  data: Uint8Array;
  values: Pick<AiValues, "edge" | "feather">;
}

export type ShapeReply = { id: number; coverage: Uint8Array } | { id: number; error: string };
