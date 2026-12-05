// The models are pinned: a fixed revision, its SHA-256 and its size, from
// origins the manifest declares, so Safelight downloads exactly that file.

import { describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { MODELS, sizeText } from "../src/models";

const declared = (url: string) =>
  manifest.permissions.network.some((entry) => {
    const { hostname } = new URL(url);
    const host = entry.replace(/^https:\/\//, "");
    return host.startsWith("*.") ? hostname.endsWith(host.slice(1)) : hostname === host;
  });

describe("model pins", () => {
  it("pins the scene model to Sky Replacement's revision of PP-MobileSeg-Base", () => {
    expect(MODELS.scene).toMatchObject({
      url: "https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx/resolve/3d2263fef56e6e9ad46292c76df5bde354ff9261/pp-mobileseg-base.onnx",
      sha256: "7ce5e6dd5ca4496bab5b995dc14b6c5218d48f75c0abbb5c90093473614c033f",
      bytes: 24_139_151,
      inputSize: 512,
    });
  });

  it("pins the subject model to rembg's release of U2-Netp", () => {
    expect(MODELS.subject).toMatchObject({
      url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
      sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
      bytes: 4_574_861,
      inputSize: 320,
    });
  });

  it("downloads from https origins the manifest declares, with a reason", () => {
    for (const m of Object.values(MODELS)) {
      expect(m.url.startsWith("https://")).toBe(true);
      expect(declared(m.url)).toBe(true);
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    // Where their hosts send the files.
    expect(declared("https://us.aws.cdn.hf.co/xet-bridge-us/x")).toBe(true);
    expect(declared("https://release-assets.githubusercontent.com/x")).toBe(true);
    expect(manifest.permissions.reason).toMatch(/24 MB/);
    expect(manifest.permissions.reason).toMatch(/4\.6 MB/);
  });

  it("names the sizes as the manifest does", () => {
    expect(sizeText("scene")).toBe("24 MB");
    expect(sizeText("subject")).toBe("4.6 MB");
  });
});
