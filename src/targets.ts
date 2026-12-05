// AI Select, a Safelight extension (GPL-3.0-or-later).
// What a component can select, which model finds it, and the values a
// component keeps in the edit.

export type ModelId = "scene" | "subject";

export type TargetId = "subject" | "sky" | "people" | "water" | "mountains" | "buildings" | "vegetation";

export interface Target {
  id: TargetId;
  label: string;
  /** The tooltip on the choice. */
  tip: string;
  model: ModelId;
  /** For the scene model: the ADE20K classes (0-based, as the model numbers
   *  its outputs) whose shares are added up. */
  classes: readonly number[];
  /** What the panel says while it looks. */
  finding: string;
  /** What the panel says when the photo holds none of it. */
  nothing: string;
}

// ADE20K's 150 classes, by their place in the model's output: 1 building,
// 2 sky, 4 tree, 9 grass, 12 person, 16 mountain, 17 plant, 21 water, 25 house,
// 26 sea, 48 skyscraper, 60 river, 66 flower, 68 hill, 72 palm, 79 hovel,
// 84 tower, 109 swimming pool, 113 waterfall, 128 lake.
export const TARGETS: readonly Target[] = [
  { id: "subject", label: "Subject", tip: "The photo's main subject, whatever it is", model: "subject", classes: [], finding: "Finding the subject", nothing: "No clear subject found in this photo." },
  { id: "sky", label: "Sky", tip: "The sky, clouds included", model: "scene", classes: [2], finding: "Finding the sky", nothing: "No sky found in this photo." },
  { id: "people", label: "People", tip: "Every person in the photo", model: "scene", classes: [12], finding: "Finding people", nothing: "No people found in this photo." },
  { id: "water", label: "Water", tip: "Sea, lakes, rivers, pools and waterfalls", model: "scene", classes: [21, 26, 60, 109, 113, 128], finding: "Finding water", nothing: "No water found in this photo." },
  { id: "mountains", label: "Mountains", tip: "Mountains and hills", model: "scene", classes: [16, 68], finding: "Finding mountains", nothing: "No mountains found in this photo." },
  { id: "buildings", label: "Buildings", tip: "Buildings, houses, towers and huts", model: "scene", classes: [1, 25, 48, 79, 84], finding: "Finding buildings", nothing: "No buildings found in this photo." },
  { id: "vegetation", label: "Vegetation", tip: "Trees, grass, plants and flowers", model: "scene", classes: [4, 9, 17, 66, 72], finding: "Finding vegetation", nothing: "No vegetation found in this photo." },
];

const BY_ID = new Map<string, Target>(TARGETS.map((t) => [t.id, t]));

export const isTargetId = (value: unknown): value is TargetId => typeof value === "string" && BY_ID.has(value);

export function targetOf(id: TargetId): Target {
  const target = BY_ID.get(id);
  if (!target) throw new RangeError(`no target ${id}`);
  return target;
}

/** The scene model's targets, in the order the worker returns their planes. */
export const SCENE_TARGETS: readonly Target[] = TARGETS.filter((t) => t.model === "scene");

export interface AiValues {
  target: TargetId;
  /** -100 (shrink) to 100 (grow). */
  edge: number;
  /** 0 to 100. */
  feather: number;
}

export const DEFAULT_TARGET: TargetId = "subject";
export const DEFAULT_EDGE = 0;
/** Fuzzy Select's. */
export const DEFAULT_FEATHER = 10;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const finiteOr = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

// raw is core's persisted mask-component values bag: untyped, and may come from
// presets, sidecars or older files, so every field is checked here.
export function normalizeValues(raw: Record<string, unknown>): AiValues {
  return {
    target: isTargetId(raw.target) ? raw.target : DEFAULT_TARGET,
    edge: Math.round(clamp(finiteOr(raw.edge, DEFAULT_EDGE), -100, 100)),
    feather: Math.round(clamp(finiteOr(raw.feather, DEFAULT_FEATHER), 0, 100)),
  };
}
