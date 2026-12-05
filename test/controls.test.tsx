// The component's panel in Masking: Find, Edge and Feather, laid out as Fuzzy
// Select's, and the model's download the first time it is needed.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as React from "react";
import { AiControls, TIPS } from "../src/controls";
import { MODELS, forgetModelFiles } from "../src/models";
import { initRuntime } from "../src/rt";
import { resetUi, setUi } from "../src/state";
import { fakeApi, type Rig } from "./support/fake-api";

let rig: Rig;

function draw(values: Record<string, unknown> = { target: "sky", edge: 0, feather: 0 }) {
  const patches: Record<string, unknown>[] = [];
  const commits: string[] = [];
  const view = render(
    React.createElement(AiControls, { values, setValues: (p) => void patches.push(p), commit: (l) => void commits.push(l) }),
  );
  return { ...view, patches, commits };
}

beforeEach(() => {
  resetUi();
  rig = fakeApi({ kept: [MODELS.scene.sha256] });
  initRuntime(rig.api);
  forgetModelFiles();
});
afterEach(() => cleanup());

describe("AiControls", () => {
  it("offers the seven targets in a choice named Find, with no label above it, and the chosen one's tooltip", async () => {
    const { container } = draw();
    expect(container.querySelector("[data-field]")).toBeNull();
    const select = screen.getByLabelText("Find") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Subject", "Sky", "People", "Water", "Mountains", "Buildings", "Vegetation"]);
    expect(select.value).toBe("sky");
    expect(select.title).toBe(`${TIPS.find} Sky: The sky, clouds included.`);
    await act(async () => {});
  });

  it("changes the target as one undo step", async () => {
    const { patches, commits } = draw();
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "water" } });
    expect(patches).toEqual([{ target: "water" }]);
    expect(commits).toEqual(["AI Select Find"]);
    await act(async () => {});
  });

  it("has Edge and Feather sliders as Fuzzy Select's, each committed by name", async () => {
    const { container, patches, commits } = draw({ target: "sky", edge: -20, feather: 15 });
    const [edge, feather] = rig.sliders(container);
    expect(edge).toMatchObject({ label: "Edge", value: -20, min: -100, max: 100, step: 1, defaultValue: 0, title: TIPS.edge });
    expect(feather).toMatchObject({ label: "Feather", value: 15, min: 0, max: 100, step: 1, defaultValue: 10, title: TIPS.feather });
    edge.onChange(30);
    edge.onCommit?.();
    feather.onChange(5);
    feather.onCommit?.();
    expect(patches).toEqual([{ edge: 30 }, { feather: 5 }]);
    expect(commits).toEqual(["AI Select Edge", "AI Select Feather"]);
    await act(async () => {});
  });

  it("offers the model's download when it isn't kept, and shows its progress", async () => {
    draw({ target: "subject" });
    const button = await screen.findByRole("button", { name: "Download model" });
    expect(button.dataset.variant).toBe("primary");
    expect(button.dataset.size).toBe("sm");
    expect(button.title).toMatch(/4\.6 MB/);
    fireEvent.click(button);
    const file = rig.files.get(MODELS.subject.sha256)!;
    expect(file.downloads).toBe(1);
    act(() => file.progress(2_287_430, 4_574_861));
    expect(screen.getByText("Downloading the subject model")).toBeTruthy();
    expect(Number(screen.getByRole("progressbar").dataset.value)).toBeCloseTo(0.5);
    await act(async () => file.finish());
    expect(screen.queryByRole("button", { name: "Download model" })).toBeNull();
    expect(rig.refreshes).toEqual(["ai"]);
  });

  it("shows nothing to download when the model is kept", async () => {
    draw({ target: "sky" });
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Download model" })).toBeNull();
  });

  it("says when the photo holds none of the target, but not while it looks", async () => {
    rig.develop.setState({ photoId: "p1" });
    draw({ target: "sky" });
    act(() => setUi({ empty: ["p1|sky", "p2|water"] }));
    expect(screen.getByText("No sky found in this photo.")).toBeTruthy();
    act(() => setUi({ finding: ["p1|sky"] }));
    expect(screen.queryByText("No sky found in this photo.")).toBeNull();
    await act(async () => {});
  });

  it("says nothing of another photo's or target's empty detection", async () => {
    rig.develop.setState({ photoId: "p1" });
    draw({ target: "sky" });
    act(() => setUi({ empty: ["p2|sky", "p1|water"] }));
    expect(screen.queryByText(/found in this photo/)).toBeNull();
    await act(async () => {});
  });

  it("says what it is looking for while it looks, and an error until dismissed", async () => {
    rig.develop.setState({ photoId: "p1" });
    draw({ target: "mountains" });
    act(() => setUi({ finding: ["p1|mountains"], error: "The detection failed: no memory" }));
    expect(screen.getByText("Finding mountains")).toBeTruthy();
    expect(screen.getByText("The detection failed: no memory")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("The detection failed: no memory")).toBeNull();
    await act(async () => {});
  });
});
