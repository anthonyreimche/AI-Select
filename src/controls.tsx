// AI Select, a Safelight extension (GPL-3.0-or-later).
// The component's panel in Masking: what it selects, its Edge and Feather, and
// the model's download the first time it is needed. Laid out as Fuzzy Select's
// panel is, the choice unlabelled as Masking's own choices are, with Lens
// Blur's status lines.

import type { MaskComponentControlsProps } from "./safelight";
import { React, api } from "./rt";
import { checkModel, downloadModel } from "./actions";
import { MODELS, sizeText } from "./models";
import { findingKey, setUi, useUi } from "./state";
import { DEFAULT_EDGE, DEFAULT_FEATHER, TARGETS, isTargetId, normalizeValues, targetOf, type ModelId } from "./targets";

export const TIPS = {
  find: "What to select. The subject is found by one model, and the sky and the parts of a scene by another.",
  edge: "Grow (right) or shrink (left) the selection's outline.",
  feather: "Softens the edge of the selection.",
};

const OPTIONS = TARGETS.map((t) => ({ value: t.id, label: t.label }));

/** The download button's tooltip, by model. */
const DOWNLOAD_TIPS: Record<ModelId, string> = {
  scene: "Downloads the scene model ({size}) once and keeps it. It runs on this computer: your photos are never uploaded.",
  subject: "Downloads the subject model ({size}) once and keeps it. It runs on this computer: your photos are never uploaded.",
};

export function AiControls({ values, setValues, commit }: MaskComponentControlsProps) {
  const { Slider } = api.components;
  const { Button, ProgressBar, Row, Select, Stack, Text } = api.ui;
  const t = api.i18n.useT();
  const { target: targetId, edge, feather } = normalizeValues(values);
  const target = targetOf(targetId);
  const model = MODELS[target.model];
  const ui = useUi();
  const photoId = api.stores.useDevelopStore((s) => s.photoId);
  const modelState = ui.models[target.model];
  const key = photoId === null ? null : findingKey(photoId, targetId);
  const finding = key !== null && ui.finding.includes(key);
  const nothing = key !== null && !finding && ui.empty.includes(key);

  React.useEffect(() => void checkModel(target.model), [target.model]);

  return (
    <Stack gap={6}>
      <Select
        ariaLabel={t("Find")}
        title={t(`${TIPS.find} {target}: {detail}.`, { target: t(target.label), detail: t(target.tip) })}
        value={targetId}
        options={OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
        onChange={(v) => {
          if (!isTargetId(v)) return;
          setValues({ target: v });
          // Undo's step names are stored with the edit, so they stay English.
          commit("AI Select Find");
        }}
      />
      <Stack gap={2}>
        <Slider
          title={t(TIPS.edge)}
          label={t("Edge")}
          value={edge}
          min={-100}
          max={100}
          step={1}
          defaultValue={DEFAULT_EDGE}
          onChange={(v) => setValues({ edge: v })}
          onCommit={() => commit("AI Select Edge")}
        />
        <Slider
          title={t(TIPS.feather)}
          label={t("Feather")}
          value={feather}
          min={0}
          max={100}
          step={1}
          defaultValue={DEFAULT_FEATHER}
          onChange={(v) => setValues({ feather: v })}
          onCommit={() => commit("AI Select Feather")}
        />
      </Stack>
      {modelState === "missing" && (
        <Button
          variant="primary"
          size="sm"
          title={t(DOWNLOAD_TIPS[target.model], { size: sizeText(target.model) })}
          onClick={() => void downloadModel(target.model)}
        >
          {t("Download model")}
        </Button>
      )}
      {modelState === "downloading" && (
        <Stack gap={4}>
          <Text tone="secondary">{t(model.downloading)}</Text>
          <ProgressBar value={ui.progress[target.model]} label={t(model.downloading)} />
        </Stack>
      )}
      {finding && (
        <Stack gap={4}>
          <Text tone="secondary">{t(target.finding)}</Text>
          <ProgressBar indeterminate label={t(target.finding)} />
        </Stack>
      )}
      {nothing && <Text tone="secondary">{t(target.nothing)}</Text>}
      {ui.error && (
        <Row gap={6} align="flex-start">
          <div style={{ flex: 1 }}>
            <Text tone="secondary" selectable>
              {ui.error}
            </Text>
          </div>
          <Button variant="ghost" size="sm" aria-label={t("Dismiss")} onClick={() => setUi({ error: null })}>
            ✕
          </Button>
        </Row>
      )}
    </Stack>
  );
}
