# Copybook Studio

Turn **scans of any calligrapher's copybook** into single glyphs, build a searchable glyph library, lay them out on A4 practice sheets, and export printable PDFs.

This is not a fixed copybook — it is a **workshop for making copybooks**. Swap in another set of scans and a transcription, and you get another calligrapher's copybook.

Bundled with one ready-made library: **Zhao Mengfu (赵孟頫), 3,631 glyphs / 1,494 characters** (mostly running script, plus regular script). Usable out of the box.

- Only **real glyphs** (ink manuscripts / rubbings) — **no AI generation**
- Characters missing from the library are **left blank** and listed on the page
- Every glyph can be traced back to its work, page, column and row

Preview: open <http://127.0.0.1:5180> after starting the server.

---

## Features

| Module | Capability |
|---|---|
| **Locate** | Find characters on a full page of calligraphy (hanloc: vertical ink manuscripts / rubbings / woodblock prints) |
| **Align** | Global DP alignment between detected boxes and the transcription, tolerating leftovers on both sides |
| **Cleanse** | Keep only the ink (drop paper tone, watermarks, seals) and convert to "black ink + alpha" so grid lines show through |
| **Library** | SQLite, indexed by both simplified search key and traditional original; stores work / page / column / row / priority / generated flag |
| **Selection** | Ordered across works; falls back to the next tier when a character is missing; blank as the last resort |
| **Layout** | Vertical/horizontal · 田/米/plain grid · cell size 30–90 mm · chars per line · A4 |
| **Preview** | Live web preview; missing characters left blank and listed in the sidebar |
| **Export** | A4 PDF, vector grid lines, glyphs scaled proportionally |
| **Marking** | Missing-character list; AI-generated glyphs (if ever enabled) get a triangle marker and a footer note |
| **Metrics** | Coverage measured against the 3,500 common characters and a 600 M-character corpus frequency table |

---

### Cell size and line weight

**Auto-fit (on by default)**: you pick the number of cells per row; the cell size is derived from the page so the grid fills the width exactly.

```
A4 usable width 183 mm
7 cells  → 26.2 mm each, full width      9 rows per page
10 cells → 18.3 mm each, full width     14 rows per page
```

Turn auto-fit off to set the size yourself (10–90 mm) — useful when matching a printed copybook or ruled paper. In auto mode the slider is disabled and shows the computed value ("26.2 mm · auto").

For the full-page mode the rule mirrors this: horizontal fits the width by chars-per-row, vertical fits the height by chars-per-column.

**Line weight**: one slider (0.2–1.6 pt, default 0.6) controls the **outer border**; the inner cross follows at 0.67× and the mi-grid diagonals at 0.58×. The hierarchy is fixed, so you cannot end up with inner lines heavier than the border.

### Glyph editor (erase noise)

Scans bring seals, watermarks and fragments of the neighbouring character. Those should be fixable, not just excludable:

**Click a glyph in the preview → variant panel → the ✎ on a thumbnail** opens the editor:

- Drag with the left button to erase ink
- Brush 4–48 px, 25-step undo
- On save the glyph is **re-fitted automatically**: cropped to the ink bounds → centred → 80% of the canvas, matching the other 4,519 glyphs
- Edited versions are tagged "已编辑" and can be **reverted to the original** at any time

**Erase only, never draw.** Painting strokes would be forging the calligrapher — a damaged glyph stays blank or gets a better scan.

Edits live in `data/manual/` as an overlay and are **never written into library.db** (a rebuild `rmSync`s the whole database). The original file is untouched.

### Remembered settings

Your layout settings and the last text you typed are restored automatically next time:

```
practice mode · grid · cell size · cells per row · chars per line · page size
font filter · regular-script fallback · common-character count · last text
```

- Saved 500 ms after any change; saved immediately when you click **生成字帖**
- Stored in `data/settings.json` (server side — clearing browser cache does not lose it)
- **恢复默认** resets to 18 mm / 7 cells / mi-grid / copy mode

### What travels with the repo

| File | In repo | Why |
|---|---|---|
| `data/blacklist.json` | ✅ | Known-bad crops (seals, merged glyphs). A data fix, useful to everyone |
| `data/prefs.json` | ❌ | Which version *you* prefer. Personal taste |
| `data/settings.json` | ❌ | Your layout habits |
| `data/manual/` | ✅ | Manually cleaned glyph copies |

## 1. Bundled library (Zhao Mengfu)

| Work | Script | Glyphs | Priority |
|---|---|---|---|
| *Ode to the Goddess of the Luo River* (Palace Museum, Beijing) | Running | 802 | 1 |
| *Record of the Zhizhai Studio* (Shanghai Museum) | Running | 678 | 2 |
| *Former and Latter Odes on the Red Cliff* (National Palace Museum, Taipei) | Running | 920 | 2.5 |
| *Returning Home* (*Gui Qu Lai Ci*) | Running | 530 | 3 |
| *Ten Letters* (letters 2–7, Shanghai Museum) | Running | 531 | 4 |
| *Thousand Character Classic* (Palace Museum, Beijing) | Regular | 1000 | 5 |
| HCSU Zhao Mengfu regular script (rubbings) | Regular | 90 | 6 |
| **Total** | | **4,551 glyphs / 1,620 characters** | |

### Selection order

```
Running script: Luo Shen Fu → Zhi Zhai Ji → Gui Qu Lai Ci → Ten Letters
  ↓ not found in running script
Regular script: Thousand Character Classic → HCSU rubbings
  ↓ not found either
left blank (the UI lists missing characters)
```

Implemented in `workPriority()` in `tools/build_library.js`: running script has base 0, regular script base 100, plus each work's rank — smaller wins. The UI can also filter by script or by a single work.

**This ordering lives in `WORK_RANK` in `build_library.js`. Change it to your own preference when adding other calligraphers.**

### Measured coverage

Against the *Table of 3,500 Common Chinese Characters* and a 600 M-character corpus frequency table (`tools/coverage_report.js`):

| Metric | Value |
|---|---|
| Frequency-weighted coverage | **75.8%** |
| Distinct characters covered | 1,620 |

Writing modern vernacular still leaves gaps — roughly two or three blank cells per ten characters. Every missing character is a modern function word (这, 你, 么, 们, 什, 些, 她, 把, 怎 …): classical calligraphers simply never wrote them. That is a **register boundary**, not a data-volume problem, and it applies to any historical figure.

**Best suited for**: classical prose, poetry, couplets, inscriptions, mottoes.

---

## 1.5 Getting started (two options)

The repo is about 60 MB, of which 44 MB is 3,631 glyph PNGs. Pick whichever fits:

### Option A — full repo (recommended, works out of the box)

```bash
git clone https://github.com/SoraraGinkoko/copybook-studio.git
cd copybook-studio
npm install          # only pdf-lib + opencc-js
```

Then launch `启动字帖.bat` and open <http://127.0.0.1:5180>. Every glyph is included.

### Option B — code only, build your own library

```bash
git clone --depth 1 https://github.com/SoraraGinkoko/copybook-studio.git
cd copybook-studio
# drop the bundled example data (44 MB of images + the library)
rm -rf data/glyphs data/glyphs.db data/glyphs_works.json data/glyphs_qzw.json
npm install
```

Then follow section 2 to build a library from your own scans.
**Note**: `WORK_RANK` in `tools/build_library.js` is ordered for the bundled Zhao Mengfu library — adjust it for your own calligrapher.

### Comparison

| | Option A | Option B |
|---|---|---|
| Size | ~60 MB | ~5 MB (the clone itself still pulls full history) |
| Ships glyph images | yes (3,631) | no |
| Can export a PDF immediately | yes | only after you build a library |
| Suits | using it as-is | swapping in your own calligrapher |

## 2. Workflow

```
drop images → locate (hanloc) → align to transcription (DP) → ink-only → build library → serve
```

### 2.1 Drop images

Put scans into `素材\<calligrapher-or-work>\` (named `行书素材\` on the maintainer's machine); filenames do not matter.

With the watcher running, new images are renamed **in arrival order** to `01.jpg`, `02.jpg`, …

```powershell
node tools/watch_rename.js "素材\归去来兮辞"
```

Requirements: **glyph height ≥ 150 px** (image height ÷ characters per column). Below that, print quality suffers.
Watermarks, seals and paper tone do not matter — only the ink survives.

### 2.2 Locate with hanloc

Use the open-source [hanloc](https://github.com/Fusyong/locate-Chinese-character) for full-page character localization. It is built for vertical text, rubbings and ink manuscripts, and outputs four-point quads plus deskewed single-character images.

```powershell
$env:PYTHONPATH="..\_data\hanloc\src;..\_data\py312lib"
py -3.12 -m hanloc locate "素材\归去来兮辞\01.jpg" --profile modelbook --out "_data\gql_hl\01"
```

`--profile` is `modelbook` (ink manuscripts, removes red seals first) or `stele` (rubbings).

Each output folder contains `page.json` (lines / glyphs / flows), `overlay.png` (visualized boxes) and `crops/` (single characters).

### 2.3 Align and import in one command

```powershell
py -3.12 tools/import_letter.py `
  --letter 归去来兮辞 `
  --pages _data\gql_hl\01 _data\gql_hl\02 `
  --text _data\gql_text.txt `
  --slug work_gql
```

It does three things:

1. Flattens all boxes from all pages into one sequence in reading order;
2. Runs a **global DP alignment** against the transcription, allowing gaps on both sides (boxes may contain stray marks; the transcription may contain characters absent from the image). Match score uses the similarity between each box's OCR result and the candidate character;
3. Converts to "black ink + alpha" into `data/glyphs/<slug>/` and writes a contact sheet to `_data/check_<slug>.png`.

**You must eyeball the contact sheet.** One character per cell with its label underneath — any misalignment is immediately visible.

> Lesson learned: **align per section, not per whole scroll.**
> On a 500+ character run, greedy matching exhausts the text early and the last few boxes get discarded as strays.
> *Gui Qu Lai Ci* hit exactly this: the final "复奚疑" was dropped. Splitting into preface and poem and aligning each separately fixed it.

### 2.4 Build the library

```powershell
node tools/build_library.js
```

Generates `data/glyphs.db`, indexed by both simplified search key and traditional original.

### 2.5 Serve

Double-click `启动字帖.bat` and open <http://127.0.0.1:5180>.
Use `关闭字帖.bat` to stop it.

---

## 3. Adding another calligrapher

No line of code hard-codes Zhao Mengfu. To switch:

1. Put scans into `素材\<new calligrapher>\` and run `watch_rename.js`
2. Write a transcription (plain Han characters; punctuation is ignored)
3. Run `hanloc locate --profile modelbook` on each image
4. Run `import_letter.py` (`--work` = new calligrapher/work, `--script` = script type)
5. Add the new work and its rank to `WORK_RANK` / `SCRIPT_BASE` in `build_library.js`
6. Rebuild with `node tools/build_library.js`

Multiple calligraphers can coexist in one library — switch between them with the **字体** (font) dropdown.

---

## 4. AI-generated glyphs (reserved mechanism)

There are **no generated glyphs** in the current library. If you ever decide to fill gaps with AI generation, the plumbing already exists:

- Every record carries a `generated` flag
- Generated glyphs get a **red outline and a corner triangle** in the preview
- The exported PDF draws a hollow triangle in the cell and prints `AI-generated` in the footer
- The data layer can filter out all generated glyphs at any time

Generation projects evaluated (none adopted):

| Project | Verdict |
|---|---|
| [zi2zi-JiT](https://github.com/kaonashi-tyc/zi2zi-JiT) | Right idea (font style transfer DiT), but pretrained weights live on Google Drive, unreachable here; the Hugging Face mirror is empty; training from scratch needs 2000 epochs × 300 k images — not realistic |
| [CalliGAN](https://github.com/JeanWU/CalliGAN) | TensorFlow 1, painful to set up |
| FontDiffuser | Weights also on Google Drive |

**Conclusion: a glyph is either authentic or blank.**

---

## 5. Project layout

```
copybook-studio/
├─ server.js              Local HTTP server (port 5180)
├─ lib/
│  ├─ glyphdb.js          Glyph lookup (by script / work / priority)
│  ├─ layout.js           Layout math (grid, pagination, missing chars)
│  └─ pdf.js              A4 PDF rendering (pdf-lib)
├─ public/                Frontend (vanilla JS, no framework)
├─ tools/
│  ├─ watch_rename.js     Watch a scan folder, rename in arrival order
│  ├─ align_hanloc.py     DP alignment: hanloc boxes ↔ transcription
│  ├─ import_hanloc.py    Ink conversion (black + alpha)
│  ├─ import_letter.py    One-shot: align + import + contact sheet
│  ├─ build_library.js    Build the SQLite library (with selection priority)
│  ├─ coverage_report.js  Coverage against 3,500 common chars + frequency table
│  ├─ segment_qzw.py      Fallback for regular book pages: column/character split
│  ├─ crop_qzw.py         Fallback for regular book pages: cropping
│  └─ make_trad_text.js   Transcription simplified → traditional
├─ data/
│  ├─ glyphs.db           Glyph library (SQLite)
│  ├─ glyphs_works.json   Per-work glyph manifest (source, page, row, column)
│  └─ glyphs/             Cropped glyph PNGs (black ink + alpha)
├─ samples/               Sample PDFs
├─ 启动字帖.bat / 关闭字帖.bat
└─ README.md / README.en.md
```

External dependencies (not in the repo):

- `_data/hanloc/` — hanloc source
- `_data/py312lib/` — Python 3.12 packages (rapidocr, onnxruntime, opencv, numpy, Pillow)
- `行书素材/` (referred to as `素材/` in this document) — original scans, large, not committed

---

## 6. Known limitations

1. **Colophons and inscriptions pollute alignment.** Page 3 of letter 1 in the *Ten Letters* carries the Qianlong emperor's colophon (close to 200 small characters); DP treats them as body text and the whole page misaligns. Workaround: crop that half page, or skip the letter entirely.
2. **Dark rubbings are harder to locate.** When the paper tone is below 130 brightness, hanloc's detection rate drops (letter 7: only 111 of 138 characters found).
3. **Cursive joins cannot be split perfectly.** Equal-pitch cutting and ink-blob merging were both tried and both drift; hanloc's four-point quads are the best option available, but a few glyphs still carry fragments of their neighbours.
4. **Vernacular Chinese leaves gaps.** See the coverage section — a register boundary.

---

## 7. Third-party components and credits

There is no original algorithm here; every capability rests on the open-source components and public data listed below.

### 7.1 Direct dependencies (runtime)

| Component | License | Used for |
|---|---|---|
| [Node.js](https://nodejs.org/) `node:sqlite` | built-in | Glyph storage |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | MIT | A4 PDF generation, vector grid, PNG embedding |
| [opencc-js](https://github.com/nk2028/opencc-js) | Apache-2.0 | Simplified ⇄ traditional conversion (search keys, transcriptions) |
| [numpy](https://numpy.org/) | BSD-3 | DP alignment matrix |
| [Pillow](https://python-pillow.org/) | MIT-CMU | Cropping, ink conversion, contact sheets |

### 7.2 External tool (character localization)

| Component | License | Notes |
|---|---|---|
| **[hanloc](https://github.com/Fusyong/locate-Chinese-character)** | see repo | **The localization stage depends on it.** Provides `modelbook` (ink) and `stele` (rubbing) profiles, outputting four-point quads, reading order and deskewed character images |
| [RapidOCR](https://github.com/RapidAI/RapidOCR) (hanloc dependency) | Apache-2.0 | Recognizes glyphs during localization; this project only uses it as an anchor — its output never becomes the final label |
| [ONNX Runtime](https://onnxruntime.ai/) | MIT | RapidOCR inference |
| [OpenCV](https://opencv.org/) headless | Apache-2.0 | Inside hanloc |

> Before adopting hanloc this project tried hand-rolled column splitting, equal-pitch cutting and ink-blob merging — **all of them failed**: cursive joins glue characters together, so equal-pitch cuts inevitably drift. `segment_qzw.py` + `crop_qzw.py` remain only as a fallback for regular book pages such as the *Thousand Character Classic*.

### 7.3 Data sources

| Content | Source | Notes |
|---|---|---|
| *Luo Shen Fu*, *Zhi Zhai Ji*, *Gui Qu Lai Ci*, *Ten Letters* | Scans provided by the maintainer | Public-domain works |
| *Thousand Character Classic* | 书法空间 [9610.com](https://www.9610.com/) | Public-domain work; images for study only |
| 90 Zhao Mengfu regular-script glyphs | [Tongji209/HCSU](https://huggingface.co/datasets/Tongji209/HCSU) | CC BY-NC 4.0 — **non-commercial** |
| Table of 3,500 common characters | [jinghu-moon/Simplified-Chinese-Characters](https://github.com/jinghu-moon/Simplified-Chinese-Characters) | Coverage baseline |
| 600 M-character corpus frequencies | [forfudan/chinese-characters-frequency](https://github.com/forfudan/chinese-characters-frequency) | Weighted coverage baseline |

Zhao Mengfu (1254–1322) was a Yuan-dynasty calligrapher whose works are in the public domain. The copyright status of the images above follows each source's own terms; this project is for personal study of calligraphy and **must not be used commercially** (the HCSU portion is CC BY-NC 4.0).

### 7.4 Evaluated but not adopted

| Component | Verdict |
|---|---|
| [LL0mc/calligraphy_chopping_tool](https://github.com/LL0mc/calligraphy_chopping_tool) | Runs, but only suits **printed handwriting copybook PDFs** (horizontal, regular grid, pure binary). Handwritten letters are vertical photos with joined strokes; its preprocessing and column logic break down — page 1 had 45 characters and it found 2. **Not adopted**; only its review-UI concept was borrowed |
| [zi2zi-JiT](https://github.com/kaonashi-tyc/zi2zi-JiT) | Weights unavailable; training from scratch impractical |
| [CalliGAN](https://github.com/JeanWU/CalliGAN) | TensorFlow 1, painful setup |
| FontDiffuser | Weights on Google Drive |

---

## 8. Development note

The engineering here — code, cutting pipeline, alignment algorithm, debugging and documentation — was produced with the assistance of **DeepSeek's `deepseek-flash` model**, running on DeepSeek Harness.

- Model's role: writing code, tuning parameters, diagnosing failures, designing the alignment algorithm, writing docs
- Human's role: sourcing the calligraphy scans, judging whether a glyph is correct, deciding selection priorities, deciding what data to discard

Every glyph comes from a real scan. **No glyph was generated by a model.**
