// AI Select in the interface's language (Safelight 3.2.11, #326). Its text is
// keyed by the English: the component's panel reads it through api.i18n, and
// what it registers (the mask component's name, Preferences ▸ AI Select)
// Safelight translates under the same keys. Every locale file translates every
// key the extension shows; Undo's step names stay English, because they are
// saved with the edit.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { AiControls } from "../src/controls";
import { activate, deactivate } from "../src/index";
import { MODELS, forgetModelFiles } from "../src/models";
import { initRuntime } from "../src/rt";
import { resetUi, setUi, type ModelState } from "../src/state";
import { TARGETS, type TargetId } from "../src/targets";
import { fakeApi, type Rig } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const both = (state: ModelState) => ({ scene: state, subject: state });

function draw(target: TargetId, commits: string[] = []) {
  return render(
    React.createElement(AiControls, { values: { target, edge: 0, feather: 10 }, setValues: () => {}, commit: (l) => void commits.push(l) }),
  );
}

beforeEach(() => {
  resetUi();
  forgetModelFiles();
});

afterEach(() => {
  cleanup();
  deactivate();
});

/** Every key AI Select shows: what it registers, and what its panel asks for
 *  for every target, with its model missing or downloading, while it looks,
 *  when it finds nothing, and with an error. */
async function shownKeys(): Promise<Set<string>> {
  const keys = new Set<string>([manifest.name]);
  const rig: Rig = fakeApi();
  activate(rig.api);
  for (const k of rig.kinds) keys.add(k.label);
  for (const s of rig.settings) {
    if (s.title) keys.add(s.title);
    for (const f of s.fields) {
      keys.add(f.label);
      if (f.hint) keys.add(f.hint);
      if (f.type === "select") for (const o of f.options) keys.add(o.label);
    }
  }
  rig.develop.setState({ photoId: "p1" });
  for (const target of TARGETS) {
    resetUi();
    setUi({ models: both("missing") });
    draw(target.id);
    await screen.findByRole("button");
    act(() => setUi({ models: both("downloading"), finding: [`p1|${target.id}`], error: "no memory" }));
    act(() => setUi({ finding: [], empty: [`p1|${target.id}`] }));
    await act(async () => {});
    cleanup();
  }
  for (const k of rig.asked) keys.add(k);
  return keys;
}

describe("AI Select in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", async () => {
    const keys = [...(await shownKeys())].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("names the targets, sliders and download in the language in use, and keeps Undo's step names in English", async () => {
    const fr = locale("fr");
    const rig = fakeApi({ language: "fr", messages: fr });
    initRuntime(rig.api);
    const commits: string[] = [];
    const { container } = draw("sky", commits);
    const select = screen.getByLabelText(fr.Find) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toContain(fr.Sky);
    expect(select.title).toMatch(/Ciel : Le ciel, nuages compris\.$/);
    const [edge, feather] = rig.sliders(container);
    expect([edge.label, feather.label]).toEqual([fr.Edge, fr.Feather]);
    edge.onCommit?.();
    fireEvent.change(select, { target: { value: "subject" } });
    expect(commits).toEqual(["AI Select Edge", "AI Select Find"]);
    cleanup();
    draw("subject");
    const button = await screen.findByRole("button", { name: fr["Download model"] });
    expect(button.title).toMatch(/^Télécharge une seule fois le modèle de sujet \(4\.6 MB\)/);
    expect(MODELS.subject.downloading).toBe("Downloading the subject model");
  });
});
