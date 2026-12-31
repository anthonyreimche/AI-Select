// AI Select, a Safelight extension (GPL-3.0-or-later).
// A component's coverage: the photo's detection of its target, made once per
// photo and model and kept with the photo, then shaped by its Edge and
// Feather. Detections are made from the colour the masks compare, read at
// 2048 px on the long edge: the live frame for the open photo, a render for
// any other (an export, a batch, a thumbnail), as Fuzzy Select reads them.

import type { CatalogPhoto, MaskCoverageBitmap, MaskCoverageRequest } from "./safelight";
import { api } from "./rt";
import { DATA_KEY, DETECT_EDGE, contentsChange, covers, detectionRev, packDetections, sourceKeyOf, unpackDetections, type Detection } from "./detections";
import { MODELS, modelFile } from "./models";
import { srgbPixels, type Pixels } from "./pixels";
import { WorkerEstimator } from "./seg/estimator";
import type { DetectRequest } from "./seg/detector";
import type { Raster } from "./shape";
import { shapeInWorker } from "./shape-client";
import { findingKey, getUi, noteFound, setModel, setUi } from "./state";
import { normalizeValues, targetOf, type ModelId, type TargetId } from "./targets";

export const KIND_NAME = "ai";

const MAX_CACHED_PHOTOS = 8;
const MAX_SHAPED = 16;

export interface Estimator {
  detect(req: DetectRequest): Promise<Raster>;
  dispose(): void;
}

interface Kept {
  detection: Detection;
  /** False while it was made from the camera preview, before the RAW decoded:
   *  it is shown, not kept with the photo, and made again from the photo. */
  final: boolean;
}

interface Shaped {
  detection: Detection;
  edge: number;
  feather: number;
  data: MaskCoverageBitmap["data"];
}

interface PhotoCache {
  kept: Map<TargetId, Kept>;
  loading: Promise<void> | null;
}

let makeEstimator = (model: ModelId): Estimator => new WorkerEstimator({ model, loadModel: () => modelFile(model).load() });
const estimators = new Map<ModelId, Estimator>();
const cache = new Map<string, PhotoCache>();
/** Each component's bitmap and the detection it was shaped from: one made from
 *  the camera preview has the revision of the photo's own, and often another size. */
const shaped = new Map<string, Shaped>();
const jobs = new Map<string, Promise<Detection | null>>();
/** Whether each detection found its target, worked out once. */
const found = new WeakMap<Detection, boolean>();
/** Each photo's writes in order, so a slower pack never lands over a newer one. */
const writing = new Map<string, Promise<void>>();
/** Moves on when the open photo's own source arrives: a detection begun before,
 *  from the camera preview, is let go of when it finishes and made again, as
 *  Fuzzy Select's capture epoch does. */
const sourceEpochs = new Map<string, number>();
/** Open photos that had no live frame yet: asked again when it arrives. */
const awaitingSource = new Set<string>();
/** Open photos whose file was saved again, until Develop draws the new picture:
 *  the live frame still holds the old one. */
const outdated = new Set<string>();
/** Called when what Develop shows, or whether it shows, changes. */
let waiting: (() => void)[] = [];

function wake(): void {
  for (const go of waiting.splice(0)) go();
}

const epochOf = (photoId: string) => sourceEpochs.get(photoId) ?? 0;
/** Moves on when the extension stops: work begun before leaves nothing behind. */
let generation = 0;

/** For tests: how a model's estimator is made. */
export function useEstimators(make: (model: ModelId) => Estimator): void {
  makeEstimator = make;
}

const estimatorFor = (model: ModelId): Estimator => {
  let e = estimators.get(model);
  if (!e) {
    e = makeEstimator(model);
    estimators.set(model, e);
  }
  return e;
};

const openPhotoId = () => api.stores.useDevelopStore.getState().photoId;
const inDevelop = () => api.stores.useUIStore.getState().activeModule === "develop";
const photoRecord = (id: string): CatalogPhoto | undefined => api.stores.useCatalogStore.getState().photos.find((p) => p.id === id);

function cacheFor(photoId: string): PhotoCache {
  let photo = cache.get(photoId);
  if (photo) cache.delete(photoId);
  else photo = { kept: new Map(), loading: null };
  cache.set(photoId, photo);
  for (const old of cache.keys()) {
    if (cache.size <= MAX_CACHED_PHOTOS) break;
    cache.delete(old);
  }
  return photo;
}

async function loadSaved(photoId: string, photo: PhotoCache): Promise<void> {
  photo.loading ??= (async () => {
    try {
      await writing.get(photoId);
      const bytes = await api.develop.getPhotoData(DATA_KEY, photoId);
      for (const detection of (bytes && (await unpackDetections(bytes))) || [])
        if (!photo.kept.has(detection.target)) photo.kept.set(detection.target, { detection, final: true });
    } catch {
      /* nothing saved that can be read */
    }
  })();
  await photo.loading;
}

function writeDetections(photoId: string, photo: PhotoCache): void {
  const entries = [...photo.kept.values()].filter((k) => k.final).map((k) => k.detection);
  if (entries.length === 0) return;
  const write = (writing.get(photoId) ?? Promise.resolve())
    .then(async () => api.develop.putPhotoData(DATA_KEY, await packDetections(entries), photoId))
    .catch(() => {
      /* kept in memory only */
    });
  writing.set(photoId, write);
  void write.then(() => {
    if (writing.get(photoId) === write) writing.delete(photoId);
  });
}

/** Resolves once the live frame is no older than the photo's file, or can't be
 *  waited for: another photo opened, or Develop was left. */
async function settled(photoId: string): Promise<void> {
  while (outdated.has(photoId) && openPhotoId() === photoId && inDevelop()) await new Promise<void>((resolve) => waiting.push(resolve));
}

/** The colour the masks compare, as the models read it, and whether it came
 *  from the photo itself rather than the camera preview. */
async function pixelsOf(photoId: string): Promise<{ pixels: Pixels; final: boolean } | null> {
  const open = openPhotoId() === photoId && !outdated.has(photoId);
  const frame = open
    ? await api.develop.captureFloatFrame(api.stores.useDevelopStore.getState().params, { point: "mask", maxEdge: DETECT_EDGE })
    : await (async () => {
        const edit = await api.catalog.getEditState(photoId);
        const snapshot = edit?.stack[edit.currentIndex];
        if (!snapshot) return null;
        return api.develop.renderPhotoFloatFrame(photoId, snapshot.params, {
          point: "mask",
          maxEdge: DETECT_EDGE,
          ...(snapshot.paramBag ? { paramBag: snapshot.paramBag } : {}),
        });
      })();
  // The live frame is whichever photo is open by now: another one's is no use.
  if (!frame || (open && openPhotoId() !== photoId)) return null;
  return { pixels: srgbPixels(frame), final: frame.finalSource !== false };
}

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function detect(photo: CatalogPhoto, target: TargetId, rev: string, kept: PhotoCache): Promise<Detection | null> {
  const { model } = targetOf(target);
  const busy = findingKey(photo.id, target);
  const mine = generation;
  setUi((s) => ({ finding: [...s.finding, busy] }));
  try {
    await settled(photo.id);
    if (mine !== generation) return null;
    const epoch = epochOf(photo.id);
    const got = await pixelsOf(photo.id);
    if (!got) {
      if (openPhotoId() === photo.id) awaitingSource.add(photo.id);
      return null;
    }
    const { data, width, height } = got.pixels;
    const raster = await estimatorFor(model).detect({ key: sourceKeyOf(photo), final: got.final, target, rgba: data, width, height });
    const detection: Detection = { target, rev, ...raster };
    if (!got.final && epochOf(photo.id) !== epoch) {
      // Shown to whoever asked, never kept: asked again once this job is done.
      setTimeout(() => api.develop.refreshMaskCoverage(KIND_NAME), 0);
      return detection;
    }
    kept.kept.set(target, { detection, final: got.final });
    if (got.final) writeDetections(photo.id, kept);
    return detection;
  } catch (e) {
    if (mine === generation) setUi({ error: reasonOf(e) });
    return null;
  } finally {
    if (mine === generation) setUi((s) => ({ finding: s.finding.filter((k) => k !== busy) }));
  }
}

/** The photo's detection of `target`: kept, saved with the photo, or made now
 *  (one at a time per photo and target, shared by everyone asking). Null when
 *  its model isn't downloaded yet, or it can't be made. */
async function detectionFor(photo: CatalogPhoto, target: TargetId): Promise<Detection | null> {
  const { model } = targetOf(target);
  const rev = detectionRev(target, MODELS[model].sha256, sourceKeyOf(photo));
  const kept = cacheFor(photo.id);
  await loadSaved(photo.id, kept);
  const hit = kept.kept.get(target);
  if (hit?.detection.rev === rev) return hit.detection;

  const key = `${photo.id}|${rev}`;
  const running = jobs.get(key);
  if (running) return running;
  if ((await modelFile(model).status()) !== "ready") {
    if (getUi().models[model] !== "downloading") setModel(model, "missing");
    return null;
  }
  if (getUi().models[model] !== "ready") setModel(model, "ready");
  const job = detect(photo, target, rev, kept).finally(() => jobs.delete(key));
  jobs.set(key, job);
  return job;
}

/** `work`'s answer, or null as soon as `signal` aborts: a detection runs on for
 *  whoever asks next, since nothing about it depends on the asker. */
function unlessAborted<T>(work: Promise<T | null>, signal: AbortSignal): Promise<T | null> {
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    void work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(signal.aborted ? null : value);
      },
      () => resolve(null),
    );
  });
}

function rememberShaped(key: string, made: Shaped): void {
  shaped.delete(key);
  shaped.set(key, made);
  for (const old of shaped.keys()) {
    if (shaped.size <= MAX_SHAPED) break;
    shaped.delete(old);
  }
}

export async function coverage(req: MaskCoverageRequest): Promise<MaskCoverageBitmap | null> {
  try {
    const { photoId, componentId, signal } = req;
    if (signal.aborted) return null;
    const values = normalizeValues(req.values);
    const photo = photoRecord(photoId);
    if (!photo) return null;
    const detection = await unlessAborted(detectionFor(photo, values.target), signal);
    if (!detection || signal.aborted) return null;
    let hit = found.get(detection);
    if (hit === undefined) {
      hit = covers(detection);
      found.set(detection, hit);
    }
    noteFound(photoId, values.target, hit);
    const { width, height } = detection;
    const key = `${photoId}/${componentId}`;
    const { edge, feather } = values;
    const kept = shaped.get(key);
    if (kept?.detection === detection && kept.edge === edge && kept.feather === feather) return { width, height, data: kept.data.slice() };
    const data = edge === 0 && feather === 0 ? detection.data.slice() : await shapeInWorker(detection, values, signal);
    if (signal.aborted) return null;
    rememberShaped(key, { detection, edge, feather, data });
    return { width, height, data: data.slice() };
  } catch {
    return null;
  }
}

/** Once the open photo's own source arrives, drops its detections made from
 *  the camera preview (and those still being made), and asks again for one
 *  that had no frame, so they are made from the photo. Notes when its file is
 *  saved again, whose picture arrives later. */
export function watchSource(): () => void {
  const { useCatalogStore, useDevelopStore, useUIStore } = api.stores;
  const stopDevelop = useDevelopStore.subscribe((state, prev) => {
    if (state.photoId !== prev.photoId) outdated.clear();
    else if (state.photoId !== null && state.sourceSize !== prev.sourceSize && state.sourceSize.width > 0) outdated.delete(state.photoId);
    if (state.photoId !== prev.photoId || state.sourceSize !== prev.sourceSize) wake();
    if (state.photoId === null || state.photoId !== prev.photoId || state.sourceSize === prev.sourceSize) return;
    sourceEpochs.set(state.photoId, epochOf(state.photoId) + 1);
    let dropped = awaitingSource.delete(state.photoId);
    const photo = cache.get(state.photoId);
    for (const [target, k] of photo?.kept ?? [])
      if (!k.final) {
        photo?.kept.delete(target);
        dropped = true;
      }
    if (!dropped) return;
    for (const key of shaped.keys()) if (key.startsWith(`${state.photoId}/`)) shaped.delete(key);
    api.develop.refreshMaskCoverage(KIND_NAME);
  });
  const stopCatalog = useCatalogStore.subscribe((state, prev) => {
    const id = openPhotoId();
    if (id === null || state.photos === prev.photos) return;
    const now = state.photos.find((p) => p.id === id);
    const was = prev.photos.find((p) => p.id === id);
    if (now && was && now !== was && contentsChange(now) !== contentsChange(was)) outdated.add(id);
  });
  const stopModules = useUIStore.subscribe((state, prev) => {
    if (state.activeModule !== prev.activeModule) wake();
  });
  return () => {
    stopDevelop();
    stopCatalog();
    stopModules();
  };
}

export function resetCoverage(): void {
  generation++;
  for (const e of estimators.values()) e.dispose();
  estimators.clear();
  cache.clear();
  shaped.clear();
  jobs.clear();
  sourceEpochs.clear();
  awaitingSource.clear();
  outdated.clear();
  wake();
}
