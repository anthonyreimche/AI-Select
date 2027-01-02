# AI Select

A Safelight extension that adds one-click mask components to Masking: the photo's main subject, the sky, people, water, mountains, buildings or vegetation, each found for you and ready to adjust like any other mask.

The parts of the photo are found on your computer, by two small models that run on the processor. Your photos are never uploaded.

## How to use it

1. In Develop, open **Masking**, choose **+ Create Mask** (or **+ Add Component** on a mask you have) and pick **AI Select**. The component is made at once and starts looking. Masking before 3.1.6 waits for a click on the photo first.
2. Pick what to select from the list at the top of the component: **Subject**, **Sky**, **People**, **Water**, **Mountains**, **Buildings** or **Vegetation**.
3. The first time a target needs a model, choose **Download model**. The subject model is about 4.6 MB and the scene model, which finds the other six, about 24 MB. Each is downloaded once and kept.
4. The selection appears after a few seconds; if the photo holds none of what you picked, the component says so. It is found once per photo and kept with the photo, so choosing another target from the same model, reopening the photo or exporting it is quick.
5. Fine-tune it:
   - **Edge** grows (right) or shrinks (left) the selection's outline.
   - **Feather** softens its edge.

![AI Select changes from Sky to Buildings in its list, the theatre is marked in red, and the mask's Exposure brightens only the building.](media/clip-buildings.webp)

Invert, add, subtract and intersect it with Masking's other components as usual: a sky selection with a brush subtracting a tree, say.

You can choose what a new component finds in Preferences ▸ Extensions ▸ AI Select.

## Things to know

- A selection follows the photo, not its edit: changing the exposure or the white balance never makes it look again. Replacing the file or rotating the photo does. So does saving the file again in another app, on Safelight 3.3.1 or newer even when its size stays the same; the component's Edge and Feather stay as you set them.
- The parts of a scene are found by a model that knows about 150 kinds of things. Water counts sea, lakes, rivers, pools and waterfalls; Buildings counts houses, towers and huts; Vegetation counts trees, grass, plants and flowers.
- Subject finds the one thing the photo is about. On a busy scene with no clear subject it may pick out little or too much; People or Buildings then do better.
- A photo holds at most four components from extensions such as this one and Fuzzy Select.
- On a computer where its model isn't downloaded yet, a photo's AI Select components stay empty until you download it, unless the photo was already looked at elsewhere: what was found is kept with the photo.

## Languages

From 1.1.0, on Safelight 3.2.11 or newer, the component's panel in Masking and Preferences ▸ AI Select follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## The models

- **Scene model**: PP-MobileSeg-Base from PaddleSeg, trained on ADE20K, licensed under Apache-2.0. Downloaded from Hugging Face at a fixed revision. Sky Replacement uses the same model.
- **Subject model**: U2-Netp, by Xuebin Qin and colleagues, licensed under Apache-2.0. Downloaded from GitHub.

Each is checked against its SHA-256 when it is downloaded and every time it is read, and kept in Safelight's own data folder. Uninstalling AI Select removes them. See `THIRD-PARTY-NOTICES.md`.

## Credits and licence

The ONNX file of U2-Netp is the one the rembg project publishes. The detection code (tiles, the guided filter) comes from Sky Replacement, and Feather from Fuzzy Select.

GPL-3.0-or-later. See `LICENSE`.
