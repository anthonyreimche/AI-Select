// A stand-in Safelight API for unit tests, over real React and zustand. It has
// only what this extension uses: reading any other member throws, naming it,
// so a test shows what to add here when the extension starts using more.
//
// The open photo and the catalogue are zustand stores. Frames are made by
// `frame`, the models' files are kept in memory, and the kit's controls are
// plain elements that name their props in data attributes.

import * as React from "react";
import { create, type StoreApi } from "zustand";
import type {
  ButtonProps,
  CachedFile,
  CachedFileSpec,
  CatalogPhoto,
  DevelopParams,
  EditState,
  FieldProps,
  FloatCaptureOptions,
  FloatFrame,
  MaskComponentKindContribution,
  ProgressBarProps,
  RowProps,
  SafelightAPI,
  SelectProps,
  SettingsContribution,
  SliderProps,
  StackProps,
  TextProps,
} from "../../src/safelight";
import manifest from "../../safelight.json";

type FakeMembers = Pick<SafelightAPI, "version" | "extensionId" | "react" | "registerSettings" | "assetUrl" | "i18n"> & {
  settings: Pick<SafelightAPI["settings"], "get" | "set">;
  components: Pick<SafelightAPI["components"], "Slider">;
  develop: Pick<
    SafelightAPI["develop"],
    | "registerMaskComponentKind"
    | "unregisterMaskComponentKind"
    | "refreshMaskCoverage"
    | "captureFloatFrame"
    | "renderPhotoFloatFrame"
    | "getPhotoData"
    | "putPhotoData"
  >;
  stores: Pick<SafelightAPI["stores"], "useDevelopStore" | "useCatalogStore" | "useUIStore">;
  catalog: Pick<SafelightAPI["catalog"], "getEditState">;
  network: Pick<SafelightAPI["network"], "cachedFile">;
  ui: Pick<SafelightAPI["ui"], "Stack" | "Field" | "Select" | "Button" | "ProgressBar" | "Row" | "Text">;
};

export interface FakeFile extends CachedFile {
  spec: CachedFileSpec;
  kept: boolean;
  downloads: number;
  /** Ends the download under way, as Safelight would. */
  finish(error?: Error): void;
  progress(received: number, total: number): void;
}

interface DevelopState {
  photoId: string | null;
  params: DevelopParams;
  sourceSize: { width: number; height: number } | null;
}

export interface Rig {
  api: SafelightAPI;
  kinds: MaskComponentKindContribution[];
  unregistered: string[];
  settings: SettingsContribution[];
  stored: Map<string, unknown>;
  /** What putPhotoData was handed, by `${key}|${photoId}`. */
  photoData: Map<string, Uint8Array | null>;
  refreshes: string[];
  captures: { params: DevelopParams; options?: FloatCaptureOptions }[];
  renders: { photoId: string; params: DevelopParams; options?: FloatCaptureOptions }[];
  /** The models' files, by SHA-256, once asked for. */
  files: Map<string, FakeFile>;
  /** The open photo, as Develop holds it. */
  develop: { getState(): DevelopState; setState(patch: Partial<DevelopState>): void };
  catalog: StoreApi<{ photos: CatalogPhoto[] }>;
  /** The module on screen. */
  ui: StoreApi<{ activeModule: string }>;
  /** The latest props of each slider drawn in `root`, in document order. */
  sliders(root: ParentNode): SliderProps[];
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

export const photo = (id: string, extra: Partial<CatalogPhoto> = {}): CatalogPhoto =>
  ({ id, filename: `${id}.NEF`, relPath: `${id}.NEF`, folder: "", fileSize: 1000, rotation: 0, ...extra }) as CatalogPhoto;

/** A 4 × 2 mask frame, a little grey; `finalSource` false is the camera preview. */
export function frame(finalSource = true): FloatFrame {
  return { data: new Float32Array(4 * 2 * 4).fill(0.2), width: 4, height: 2, space: { encoding: "linear" }, point: "mask", inputKey: "k", finalSource } as FloatFrame;
}

export const OPEN_PARAMS = { exposure: 0.5 } as unknown as DevelopParams;
export const SAVED_PARAMS = { exposure: 1 } as unknown as DevelopParams;
export const SAVED_BAG = { "other.amount": 1 };

/** Fills `{name}` placeholders the way core does; plural forms aren't needed here. */
const fill = (text: string, values?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));

export function fakeApi(
  opts: { photos?: CatalogPhoto[]; kept?: string[]; frame?: () => FloatFrame | null; language?: string; messages?: Record<string, string> } = {},
): Rig {
  const language = opts.language ?? "en";
  const asked = new Set<string>();
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return fill(opts.messages?.[key] ?? key, values);
  };
  const kinds: MaskComponentKindContribution[] = [];
  const unregistered: string[] = [];
  const settings: SettingsContribution[] = [];
  const stored = new Map<string, unknown>();
  const photoData = new Map<string, Uint8Array | null>();
  const refreshes: string[] = [];
  const captures: Rig["captures"] = [];
  const renders: Rig["renders"] = [];
  const files = new Map<string, FakeFile>();
  const develop = create<DevelopState>()(() => ({ photoId: null, params: OPEN_PARAMS, sourceSize: null }));
  const catalog = create<{ photos: CatalogPhoto[] }>()(() => ({ photos: opts.photos ?? [photo("p1"), photo("p2")] }));
  const ui = create<{ activeModule: string }>()(() => ({ activeModule: "develop" }));
  const sliderProps = new Map<number, SliderProps>();
  let nextSlider = 0;
  const makeFrame = opts.frame ?? (() => frame());

  function cachedFile(spec: CachedFileSpec): CachedFile {
    const existing = files.get(spec.sha256);
    if (existing) return existing;
    let pending: { resolve(): void; reject(e: Error): void; onProgress?: (r: number, t: number) => void } | null = null;
    const file: FakeFile = {
      spec,
      kept: opts.kept?.includes(spec.sha256) ?? false,
      downloads: 0,
      status: async () => (file.kept ? "ready" : "missing"),
      download: ({ onProgress, signal } = {}) => {
        file.downloads++;
        return new Promise<void>((resolve, reject) => {
          pending = { resolve, reject, onProgress };
          signal?.addEventListener("abort", () => file.finish(new DOMException("The download was stopped.", "AbortError")));
        });
      },
      load: async () => {
        if (!file.kept) throw new Error(`“${spec.name}” isn't downloaded yet.`);
        return new ArrayBuffer(8);
      },
      remove: async () => void (file.kept = false),
      finish: (error) => {
        const p = pending;
        pending = null;
        if (!p) return;
        if (error) p.reject(error);
        else {
          file.kept = true;
          p.resolve();
        }
      },
      progress: (r, t) => pending?.onProgress?.(r, t),
    };
    files.set(spec.sha256, file);
    return file;
  }

  function Slider(props: SliderProps) {
    const id = React.useRef(nextSlider++).current;
    sliderProps.set(id, props);
    return React.createElement("div", { "data-slider": id, title: props.title }, `${props.label} ${props.value}`);
  }

  const Select = (props: SelectProps) =>
    React.createElement(
      "select",
      {
        "aria-label": props.ariaLabel,
        title: props.title,
        value: props.value,
        onChange: (e: React.ChangeEvent<HTMLSelectElement>) => props.onChange(e.target.value),
      },
      ...(props.options ?? []).map((o) => React.createElement("option", { key: o.value, value: o.value }, o.label)),
    );
  const Stack = ({ children, gap = 8 }: StackProps) => React.createElement("div", { "data-stack": gap }, children);
  const Row = ({ children, gap = 8 }: RowProps) => React.createElement("div", { "data-row": gap }, children);
  const Field = ({ label, children }: FieldProps) => React.createElement("label", { "data-field": label }, label, children);
  const Text = ({ children, tone }: TextProps) => React.createElement("p", { "data-tone": tone }, children);
  const ProgressBar = ({ value, indeterminate, label }: ProgressBarProps) =>
    React.createElement("div", { role: "progressbar", "aria-label": label, "data-value": indeterminate ? "indeterminate" : value });
  const Button = ({ children, variant, size, full: _full, active: _active, ...rest }: ButtonProps) =>
    React.createElement("button", { "data-variant": variant ?? "secondary", "data-size": size, ...rest }, children);

  const members: FakeMembers = {
    version: 1,
    extensionId: manifest.id,
    react: React,
    registerSettings: (c) => void settings.push(c),
    assetUrl: (path: string) => `app://bundle/__plugins__/${manifest.id}/${path}?v=${manifest.version}`,
    settings: {
      get: <T,>(key: string, fallback: T) => (stored.has(key) ? (stored.get(key) as T) : fallback),
      set: (key, value) => void stored.set(key, value),
    },
    components: { Slider },
    develop: {
      registerMaskComponentKind: (k) => void kinds.push(k),
      unregisterMaskComponentKind: (name) => void unregistered.push(name),
      refreshMaskCoverage: (name) => void refreshes.push(name),
      captureFloatFrame: async (params, options) => {
        captures.push({ params, options });
        return makeFrame();
      },
      renderPhotoFloatFrame: async (photoId, params, options) => {
        renders.push({ photoId, params, options });
        return makeFrame();
      },
      getPhotoData: async (key, photoId) => photoData.get(`${key}|${photoId}`) ?? null,
      putPhotoData: (key, data, photoId) => void photoData.set(`${key}|${photoId}`, data),
    },
    stores: {
      useDevelopStore: develop as unknown as SafelightAPI["stores"]["useDevelopStore"],
      useCatalogStore: catalog as unknown as SafelightAPI["stores"]["useCatalogStore"],
      useUIStore: ui as unknown as SafelightAPI["stores"]["useUIStore"],
    },
    catalog: {
      getEditState: async () => ({ stack: [{ params: SAVED_PARAMS, paramBag: SAVED_BAG }], currentIndex: 0 }) as unknown as EditState,
    },
    network: { cachedFile },
    i18n: {
      t,
      useT: () => t,
      language: () => language,
      useLanguage: () => language,
      onChange: () => () => {},
    },
    ui: { Stack, Field, Select, Button, ProgressBar, Row, Text } as unknown as FakeMembers["ui"],
  };

  return {
    api: strict(members, "api") as unknown as SafelightAPI,
    kinds,
    unregistered,
    settings,
    stored,
    photoData,
    refreshes,
    captures,
    renders,
    files,
    develop: { getState: develop.getState, setState: (patch) => develop.setState(patch) },
    catalog,
    ui,
    sliders: (root) => [...root.querySelectorAll("[data-slider]")].map((el) => sliderProps.get(Number(el.getAttribute("data-slider")))!),
    asked,
  };
}

/** Wraps a plain object so reading a member it lacks throws, naming the member. */
function strict<T extends object>(target: T, path: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      if (typeof key === "symbol" || key === "then" || key === "toJSON") return Reflect.get(obj, key, receiver);
      if (!(key in obj)) throw new Error(`The fake API has no ${path}.${key}. Add it to test/support/fake-api.ts.`);
      const value: unknown = Reflect.get(obj, key, receiver);
      const isPlainObject = typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
      return isPlainObject && key !== "react" ? strict(value, `${path}.${key}`) : value;
    },
  });
}
