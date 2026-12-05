// AI Select, a Safelight extension (GPL-3.0-or-later).
// What the panel's buttons do: learn whether a model is kept, and download it
// when the person asks.

import { api } from "./rt";
import { KIND_NAME } from "./coverage";
import { modelFile } from "./models";
import { getUi, setModel, setUi } from "./state";
import type { ModelId } from "./targets";

/** Learns whether the model is downloaded (without reading it), for the
 *  panel's first draw. */
export async function checkModel(id: ModelId): Promise<void> {
  if (getUi().models[id] !== "unknown") return;
  try {
    const status = await modelFile(id).status();
    if (getUi().models[id] === "unknown") setModel(id, status);
  } catch {
    setModel(id, "missing");
  }
}

const downloads = new Set<AbortController>();

/** Downloads the model; the person asked for it. Every component waiting on
 *  it is drawn once it is kept. */
export async function downloadModel(id: ModelId): Promise<void> {
  if (getUi().models[id] === "downloading") return;
  const controller = new AbortController();
  downloads.add(controller);
  setModel(id, "downloading");
  setUi((s) => ({ progress: { ...s.progress, [id]: 0 }, error: null }));
  try {
    await modelFile(id).download({
      signal: controller.signal,
      onProgress: (received, total) => setUi((s) => ({ progress: { ...s.progress, [id]: total > 0 ? received / total : 0 } })),
    });
    if (controller.signal.aborted) return;
    setModel(id, "ready");
    api.develop.refreshMaskCoverage(KIND_NAME);
  } catch (e) {
    if (controller.signal.aborted) return;
    setModel(id, "missing");
    if (!(e instanceof DOMException && e.name === "AbortError")) setUi({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    downloads.delete(controller);
  }
}

/** Stops every download under way: the extension is stopping. */
export function stopDownloads(): void {
  for (const controller of downloads) controller.abort();
  downloads.clear();
}
