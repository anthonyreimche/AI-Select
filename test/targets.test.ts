// What each choice selects: the model that finds it and, for the scene model,
// the ADE20K classes added up for it.

import { describe, expect, it } from "vitest";
import { SCENE_TARGETS, TARGETS, normalizeValues, targetOf } from "../src/targets";

// ADE20K's class names in the model's output order, for the ones used.
const ADE20K: Record<number, string> = {
  1: "building", 2: "sky", 4: "tree", 9: "grass", 12: "person", 16: "mountain", 17: "plant", 21: "water", 25: "house",
  26: "sea", 48: "skyscraper", 60: "river", 66: "flower", 68: "hill", 72: "palm", 79: "hovel", 84: "tower",
  109: "swimming pool", 113: "waterfall", 128: "lake",
};
const names = (id: Parameters<typeof targetOf>[0]) => targetOf(id).classes.map((c) => ADE20K[c]);

describe("targets", () => {
  it("offers the seven choices, the subject first", () => {
    expect(TARGETS.map((t) => t.label)).toEqual(["Subject", "Sky", "People", "Water", "Mountains", "Buildings", "Vegetation"]);
  });

  it("finds the subject with the subject model and the rest with the scene model", () => {
    expect(targetOf("subject")).toMatchObject({ model: "subject", classes: [] });
    expect(SCENE_TARGETS.map((t) => t.id)).toEqual(["sky", "people", "water", "mountains", "buildings", "vegetation"]);
  });

  it("maps each scene choice to its ADE20K classes", () => {
    expect(names("sky")).toEqual(["sky"]);
    expect(names("people")).toEqual(["person"]);
    expect(names("water")).toEqual(["water", "sea", "river", "swimming pool", "waterfall", "lake"]);
    expect(names("mountains")).toEqual(["mountain", "hill"]);
    expect(names("buildings")).toEqual(["building", "house", "skyscraper", "hovel", "tower"]);
    expect(names("vegetation")).toEqual(["tree", "grass", "plant", "flower", "palm"]);
  });

  it("never counts a class for two choices, and stays within the 150 classes", () => {
    const all = SCENE_TARGETS.flatMap((t) => t.classes);
    expect(new Set(all).size).toBe(all.length);
    for (const c of all) expect(c >= 0 && c < 150).toBe(true);
  });

  it("gives every choice a tooltip and a line to show while it looks", () => {
    for (const t of TARGETS) {
      expect(t.tip.length).toBeGreaterThan(5);
      expect(t.finding.startsWith("Finding ")).toBe(true);
      expect(t.nothing).toMatch(/^No .+ found in this photo\.$/);
    }
  });
});

describe("what the panel says when a target isn't there", () => {
  it("names the target", () => {
    expect(targetOf("sky").nothing).toBe("No sky found in this photo.");
    expect(targetOf("people").nothing).toBe("No people found in this photo.");
    expect(targetOf("subject").nothing).toBe("No clear subject found in this photo.");
  });
});

describe("normalizeValues", () => {
  it("fills what is missing with the defaults", () => {
    expect(normalizeValues({})).toEqual({ target: "subject", edge: 0, feather: 10 });
  });

  it("keeps a known target and holds the sliders to their ranges", () => {
    expect(normalizeValues({ target: "sky", edge: -250, feather: 140.4 })).toEqual({ target: "sky", edge: -100, feather: 100 });
    expect(normalizeValues({ target: "clouds", edge: "x", feather: NaN })).toEqual({ target: "subject", edge: 0, feather: 10 });
    expect(normalizeValues({ target: "water", edge: 12.6, feather: 3.2 })).toEqual({ target: "water", edge: 13, feather: 3 });
  });
});
