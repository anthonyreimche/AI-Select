// What activate() registers: one mask component kind, which Masking lists as
// "AI Select", and the preference for what a new component finds.

import { describe, expect, it } from "vitest";
import { DEFAULT_TARGET_SETTING, SETTINGS, activate, deactivate } from "../src/index";
import { AiControls } from "../src/controls";
import { coverage } from "../src/coverage";
import { downloadModel } from "../src/actions";
import { MODELS, forgetModelFiles } from "../src/models";
import { getUi } from "../src/state";
import { fakeApi } from "./support/fake-api";

describe("activate", () => {
  it("registers one kind of mask component, with its panel and coverage", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.kinds).toHaveLength(1);
    expect(rig.kinds[0]).toMatchObject({ name: "ai", label: "AI Select", icon: "◈", commitLabel: "AI Select", Controls: AiControls, coverage });
    expect(rig.kinds[0].onPoint).toBeUndefined();
  });

  it("has nothing to place, so Masking makes it straight from its menus", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect("onPoint" in rig.kinds[0]).toBe(false);
    expect(rig.kinds[0].markers).toBeUndefined();
  });

  it("starts a component on the subject, with Edge at 0 and Feather at Fuzzy Select's 10", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.kinds[0].create()).toEqual({ target: "subject", edge: 0, feather: 10 });
  });

  it("starts it on what the person chose in Preferences", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.settings).toEqual([SETTINGS]);
    const [field] = SETTINGS.fields;
    expect(field).toMatchObject({ key: DEFAULT_TARGET_SETTING, type: "select", default: "subject" });
    rig.stored.set(DEFAULT_TARGET_SETTING, "sky");
    expect(rig.kinds[0].create()).toMatchObject({ target: "sky" });
    rig.stored.set(DEFAULT_TARGET_SETTING, "nonsense");
    expect(rig.kinds[0].create()).toMatchObject({ target: "subject" });
  });

  it("keeps a component's values small and plain", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(JSON.stringify(rig.kinds[0].create()).length).toBeLessThan(100);
  });

  it("stops a model download under way when it stops, touching nothing after", async () => {
    const rig = fakeApi();
    activate(rig.api);
    forgetModelFiles();
    const downloading = downloadModel("subject");
    const file = rig.files.get(MODELS.subject.sha256)!;
    deactivate();
    await downloading;
    expect(file.kept).toBe(false);
    expect(getUi().error).toBeNull();
    expect(rig.refreshes).toEqual([]);
  });

  it("takes its kind back when it stops", () => {
    const rig = fakeApi();
    activate(rig.api);
    deactivate();
    expect(rig.unregistered).toEqual(["ai"]);
  });
});
