// AI Select, a Safelight extension (GPL-3.0-or-later).
// What the panel shows besides the component's values: whether each model is
// kept, a download's progress, what is being looked for, and the last error.

import { React } from "./rt";
import type { ModelId } from "./targets";

export type ModelState = "unknown" | "missing" | "ready" | "downloading";

export interface UiState {
  models: Readonly<Record<ModelId, ModelState>>;
  /** A download's progress, 0 to 1, by model. */
  progress: Readonly<Record<ModelId, number>>;
  /** `${photoId}|${target}` for each detection under way. */
  finding: readonly string[];
  /** `${photoId}|${target}` for each detection that found nothing. */
  empty: readonly string[];
  error: string | null;
}

const INITIAL: UiState = {
  models: { scene: "unknown", subject: "unknown" },
  progress: { scene: 0, subject: 0 },
  finding: [],
  empty: [],
  error: null,
};

let state: UiState = INITIAL;
const listeners = new Set<() => void>();

export const getUi = (): UiState => state;

export function setUi(patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  for (const listener of listeners) listener();
}

export function subscribeUi(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useUi = (): UiState => React.useSyncExternalStore(subscribeUi, getUi);

export const setModel = (id: ModelId, value: ModelState) => setUi((s) => ({ models: { ...s.models, [id]: value } }));

const MAX_EMPTY = 64;

export const findingKey = (photoId: string, target: string) => `${photoId}|${target}`;

/** Notes whether the detection of `target` in photo `photoId` found it. */
export function noteFound(photoId: string, target: string, found: boolean): void {
  const key = findingKey(photoId, target);
  const listed = state.empty.includes(key);
  if (found === !listed) return;
  // A batch export notes every photo it covers: the newest few are enough.
  setUi((s) => ({ empty: found ? s.empty.filter((k) => k !== key) : [...s.empty, key].slice(-MAX_EMPTY) }));
}

export function resetUi(): void {
  state = INITIAL;
  for (const listener of listeners) listener();
}
