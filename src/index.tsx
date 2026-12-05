// AI Select, a Safelight extension (GPL-3.0-or-later).
//
// One-click mask components for the subject, the sky, people, water,
// mountains, buildings and vegetation, found by models that run on the
// person's computer, as a kind of component in Masking.

import type { SafelightAPI, SettingsContribution } from "./safelight";
import { initRuntime, api } from "./rt";
import { stopDownloads } from "./actions";
import { AiControls } from "./controls";
import { KIND_NAME, coverage, resetCoverage, watchSource } from "./coverage";
import { forgetModelFiles } from "./models";
import { resetUi } from "./state";
import { DEFAULT_EDGE, DEFAULT_FEATHER, DEFAULT_TARGET, TARGETS, isTargetId } from "./targets";

export const DEFAULT_TARGET_SETTING = "defaultTarget";

export const SETTINGS: SettingsContribution = {
  fields: [
    {
      key: DEFAULT_TARGET_SETTING,
      label: "A new selection finds",
      type: "select",
      default: DEFAULT_TARGET,
      options: TARGETS.map((t) => ({ value: t.id, label: t.label })),
    },
  ],
};

let stopWatching: (() => void) | null = null;

function newTarget() {
  const chosen = api.settings.get<unknown>(DEFAULT_TARGET_SETTING, DEFAULT_TARGET);
  return isTargetId(chosen) ? chosen : DEFAULT_TARGET;
}

export function activate(host: SafelightAPI): void {
  initRuntime(host);
  host.registerSettings(SETTINGS);
  host.develop.registerMaskComponentKind({
    name: KIND_NAME,
    label: "AI Select",
    icon: "◈",
    commitLabel: "AI Select",
    create: () => ({ target: newTarget(), edge: DEFAULT_EDGE, feather: DEFAULT_FEATHER }),
    Controls: AiControls,
    coverage,
  });
  stopWatching = watchSource();
}

export function deactivate(): void {
  stopWatching?.();
  stopWatching = null;
  stopDownloads();
  resetCoverage();
  forgetModelFiles();
  resetUi();
  api?.develop.unregisterMaskComponentKind(KIND_NAME);
}
