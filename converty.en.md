# Converty — Client-Side File Conversion Engine

Dec 13, 2026[View project](https://github.com/ridwanmuh3/converty)

Thirty-two browser tools (file converters and developer utilities) running 100% inside the browser: zero server uploads, zero accounts, isolated Web Workers, strict Content Security Policy enforcement, and full offline PWA functionality.

**Type**
: Project

**Timeline**
: Sep 2026 – Dec 2026

**Stack**
: SvelteKit 3 · Svelte 5 · TypeScript · Tailwind CSS 4 · Web Workers · WebCodecs · pdf.js · pdf-lib

> Thirty-two browser tools (file converters and developer utilities) running 100% inside the browser: zero server uploads, zero accounts, isolated Web Workers, strict Content Security Policy enforcement, and full offline PWA functionality.

|            |                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Type**   | Portfolio / engineering showcase                                                                                                     |
| **Role**   | Solo — manifest design, web worker pipelines, memory scheduler, PWA architecture, test tooling                                       |
| **Stack**  | SvelteKit 3 · Svelte 5 (runes) · TypeScript · Tailwind CSS 4 · Web Workers · WebCodecs · `pdfjs-dist` · `pdf-lib` · `docx` · `jspdf` |
| **Status** | Production-ready static PWA; fully offline capable, zero server dependencies                                                         |
| **Repo**   | [`converty`](https://github.com/ridwanmuh3/converty)                                                                                 |

---

## 1. Project Overview

Web-based file converters usually come with a hidden tax: privacy risks, paywalls, file size caps, and uploading confidential documents to third-party servers. The fundamental engineering challenge is not styling a file input — it is **running multi-format document, image, and media transcoding directly inside browser engines** while maintaining UI responsiveness, protecting client memory from crashing, and enforcing verifiable zero-trust privacy.

Converty models a zero-server utility suite: convert PDFs to Word documents, demux video audio via WebCodecs, transcode images, reorganise and annotate PDF pages, merge/split PDFs, and encode MP3s — all executed client-side inside Web Workers, with a finished result feeding straight into the next tool.

The core implementation relies on three structural guarantees:

1. **Worker-Isolated Pipeline Architecture**: All CPU-heavy parsers, decoders, and encoders run off the main thread across seven specialized worker entries (`audio`, `document`, `image`, `image-pdf`, `pdf-edit`, `pdf-image`, `video`).

2. **Network Exfiltration Block (`connect-src 'self'`)**: Content Security Policy hashes guarantee that even if a dependency contains malicious logic, the browser blocks any outbound data transfer during conversions.

3. **Capability-Aware Concurrency & Memory Ceilings**: A client-side scheduler detects CPU cores and RAM to run 2-up concurrency on capable desktops while capping file and memory bounds to protect mobile browsers.

### At a glance

| Dimension                 | Value                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Integrated tools          | 32 tools across audio, image, document, PDF-page editing and developer data formats     |
| Web Worker entries        | 7 isolated worker bundles (`src/lib/workers/entries/`)                                  |
| Network dependencies      | 0 runtime API endpoints; 100% static prerendered assets                                 |
| Security Policy           | Strict CSP (`connect-src 'self'`), zero telemetry, zero 3rd-party scripts               |
| Memory safety cap         | 25 MB file limit, 100 MB batch input ceiling                                            |
| PWA offline budget        | Shell precached + 50 MB LRU worker cache cap                                            |
| Verification suite        | 244 E2E Playwright checks, 376 design/SEO audits, 17-pipeline perf and peak-memory gate |
| Measured main-thread cost | 0 ms longest task on every gated pipeline                                               |

### What is intentionally out of scope

Converty is a browser-first engineering showcase. Server-side OCR for scanned images is omitted to avoid multi-megabyte binary bloat. PDF document export uses block-layout rendering rather than full browser print engine replication (`window.print()`), restricting document generation to Latin script (WinAnsi). Heavy FFmpeg WASM binaries were intentionally avoided in favor of lightweight native browser APIs (WebCodecs, `AudioContext`, `createImageBitmap`).

Two limits are stated on the page rather than hidden. Non-Latin scripts are refused at parse time with an explicit message: jsPDF's core fonts are WinAnsi, and a subsetted Unicode font is a lazy-loaded asset with its own fidelity pass. HEIC is decoded by a WASM build (`libheif-js`) rather than an eval-based wrapper, so the route converts under a policy that forbids `'unsafe-eval'` instead of explaining that it cannot.

---

## 2. Features

### User experience & Intake

- **Universal file intake** — a drag-and-drop landing interface with automatic MIME and extension detection, routing dropped files to valid output format options.

- **Mixed-batch conversion** — convert multiple distinct file types in a single queue without manually jumping between individual tool pages.

- **Instant output previews** — real-time image thumbnails, first-page PDF canvas renderings, and audio waveforms/durations.

- **Option persistence** — per-tool settings (compression levels, PDF orientation, page ranges) saved locally in `localStorage` with a single-click reset.

- **Progressive Web App** — installable desktop/mobile app powered by a Service Worker that precaches the application shell for full offline usage.

- **Result chaining** — a finished job grows a ghost button that offers only the outputs the produced file can legally feed into, then hands the file to the next tool without a download or a re-drop. Combined single-file results chain too; archives never do.

- **Tool switcher** — a grouped, type-to-filter combobox in the navigation (Escape to close, arrow keys, 44 px targets, shared-extension matching) so switching tools never costs a trip back to the home page.

### Document & PDF Engineering

- **Word → PDF** — parses OOXML structures directly (`fflate` + custom layout parser) and streams layout positioning into `jsPDF` block structures and `autoTable`. Vertical merges follow `vMerge` semantics, cell images and nested tables render instead of vanishing, and anything the renderer cannot draw surfaces as a notice rather than a silent drop.

- **Excel → PDF** — extracts workbook matrix data via SheetJS and constructs structured PDF tables.

- **PDF → Word** — extracts text positions via `pdfjs-dist`, detects column gutters before grouping lines, keeps bold and italic via the resolved font name, and constructs structured DOCX elements via `docx`. A two-column page is read column by column instead of being emitted as interleaved text or an invented table.

- **PDF page editor** (`/pdf-editor`) — a lazy thumbnail grid with drag-and-drop **and** keyboard reordering, rotate, delete, duplicate and restore; one `pdf-lib` write produces the output. Deliberately a page rather than a manifest tool, because an editor is a different page shape from a batch converter.

- **PDF annotation** — three thin routes over one `pdf-lib` pipeline: `/watermark-pdf` (text, opacity, rotation, nine anchors), `/page-numbers-pdf` (six edges, `1` / `1 / N` / `Page 1 of N`, start value, skip first) and `/header-footer-pdf` (left/centre/right text). Page ranges reuse the tested `parseRanges()` from Split PDF.

- **PDF Manipulation** — reorderable PDF merging (`merge-pdf`) and custom page-range extraction (`split-pdf`) executing via `pdf-lib`.

- **Image → PDF & PDF → JPG** — convert images into single or multi-page PDFs; rasterize PDF pages to JPEG images rendered on `OffscreenCanvas` and delivered via `fflate` streaming ZIP files.

### Media & Audio Processing

- **Video → MP3** — demuxes MP4/MOV audio streams with `mp4box`, decodes raw audio via native `WebCodecs`, and encodes MP3 files off the main thread using `lamejs`.

- **Audio Transcoding** — decodes input audio using browser `AudioContext`, resamples to 16-bit PCM WAV, or encodes to MP3 at a selectable 64/96/128/192/320 kbps, with the requested bitrate carried through the worker protocol. Multichannel sources are summed to stereo (`C·0.707 + Ls·0.5`) instead of silently losing the centre channel, and peak metering reads every channel so a one-sided file cannot preview as healthy.

- **Image Processing & Compression** — client-side image transcoding (PNG, JPEG, WebP) and quality/dimension compression using `createImageBitmap` and `OffscreenCanvas`.

- **HEIC decoding** — HEIC/HEIF is decoded with `libheif-js`, an Emscripten build with no eval-based glue, inside the image worker. The ~0.5 MB WASM module is lazy: the first HEIC job downloads it with the size stated on the page, and later jobs reuse the cache. The earlier `heic2any` wrapper compiled dispatch functions with `new Function`, which this site's policy blocks, so every HEIC job used to fail — the replacement was measured against the policy, not assumed to fit.

### Engineering & Quality Assurance

- **Zero-trust security audit** — automated E2E assertion guaranteeing zero HTTP POST/PUT requests, zero request bodies, and zero third-party domain calls during conversions.

- **CPU-calibrated benchmark gate** — every one of the 17 gated pipelines is measured for p50/p95 duration, long tasks and peak memory against a hardware-calibrated baseline (`test/perf.mjs`), so an OOM-class regression fails the build instead of being reported and ignored.

- **Design & SEO audit suite** — 376 automated checks asserting WCAG AA contrast, 44 px touch targets, keyboard navigation, dark mode, and Lighthouse-style metrics across all 20 prerendered pages.

- **Manifest invariants** — `TOOLS` is validated at module load and at prerender time: every declared pipeline, worker family, option and limitation has to exist, so a route cannot ship half-registered.

---

## 3. Tech Stack

| Layer                            | Technologies                                                                          | Why it is here                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Frontend & UI**                | SvelteKit 3, Svelte 5 (runes), TypeScript, Tailwind CSS 4, `@sveltejs/adapter-static` | High-performance reactive UI using Svelte 5 runes, fully prerendered as static HTML/JS        |
| **State & Declarative Manifest** | Declarative Tool Manifest (`src/lib/tools/`)                                          | Single source of truth for routes, worker routing, file acceptance, SEO, and options          |
| **Worker System**                | Web Workers (ES Modules), Vite worker bundle integration                              | Off-main-thread processing isolating heavy document parsing and media encoding                |
| **PDF Processing**               | `pdfjs-dist`, `pdf-lib`, `jspdf`, `jspdf-autotable`                                   | High-fidelity PDF rendering, binary PDF creation, and page-level byte manipulations           |
| **Document Processing**          | `docx`, SheetJS (`xlsx`), `fflate`                                                    | OOXML parsing, XLSX matrix extraction, DOCX creation, and streaming ZIP compression           |
| **Media & Audio**                | WebCodecs API, `mp4box`, `@breezystack/lamejs`, `createImageBitmap`, `libheif-js`     | Native browser demuxing and hardware decoding, WASM HEIC decode, and lightweight MP3 encoding |
| **PWA & Offline**                | Service Worker, `scripts/build-sw.mjs` cache manifest generator                       | Shell precaching and dynamic worker chunk caching capped at 50 MB LRU                         |
| **Testing & Audit**              | Playwright Chromium, Custom Design/SEO Audit, CPU Calibration Harness                 | Comprehensive E2E, accessibility, CSP validation, and hardware-calibrated perf gates          |

---

## 4. Architecture

### Execution Model

The application operates entirely within the browser sandbox. The main UI thread manages user interaction, intake routing, and progress UI, delegating conversion workloads to dedicated Web Workers.

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                              BROWSER MAIN THREAD                               │
│  ┌────────────────────────┐    ┌────────────────────┐    ┌──────────────────┐  │
│  │ Svelte 5 UI (App Shell)│ ── │ Intake & Routing   │ ── │ Progress & Store │  │
│  └────────────────────────┘    └────────────────────┘    └──────────────────┘  │
└───────────────────────────────────────┬────────────────────────────────────────┘
                                        │ PostMessage (ArrayBuffer / Transferable File)
                                        ▼
┌────────────────────────────────────────────────────────────────────────────────┐
│                              WEB WORKERS (ISOLATED)                            │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────┐ │
│ │ document     │ │ pdf-edit     │ │ pdf-image    │ │ video        │ │ audio  │ │
│ │ (DOCX/XLSX)  │ │ (Merge/Split)│ │ (PDF → JPG)  │ │(WebCodecs)   │ │(LameJS)│ │
│ └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘ └────────┘ │
└───────────────────────────────────────┬────────────────────────────────────────┘
                                        │
                                        ▼
┌────────────────────────────────────────────────────────────────────────────────┐
│                        SECURITY & CONSTRAINTS BOUNDARY                         │
│  • CSP enforcement: connect-src 'self' (0 outbound network calls)              │
│  • Memory ceilings: 25 MB file limit / 100 MB batch input ceiling              │
│  • Thread Scheduler: 2-up concurrency (desktop) / 1-up sequential (mobile)     │
└────────────────────────────────────────────────────────────────────────────────┘
```

### Worker Ownership & Pipeline Distribution

| Worker Entry          | Tools Owned                                                               | Underlying Engines                                        | Data Transfer Method          |
| --------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------- |
| `document.worker.ts`  | Word → PDF, Excel → PDF, PDF → Word                                       | `pdfjs-dist`, `jspdf`, `fflate`, `docx`, SheetJS          | `ArrayBuffer` transfer        |
| `pdf-edit.worker.ts`  | Merge PDF, Split PDF, Watermark, Page numbers, Header/footer, page editor | `pdf-lib`                                                 | `ArrayBuffer` transfer        |
| `pdf-image.worker.ts` | PDF → JPG, page-editor thumbnails                                         | `pdfjs-dist`, `OffscreenCanvas`, `fflate`                 | `Blob` / Transferable Streams |
| `image-pdf.worker.ts` | Image → PDF, JPG → PDF                                                    | `pdf-lib`                                                 | `ArrayBuffer` transfer        |
| `image.worker.ts`     | Image Converter, Compress Image, HEIC → JPG                               | `createImageBitmap`, `OffscreenCanvas`, `libheif-js` WASM | Transferable `ImageBitmap`    |
| `audio.worker.ts`     | Audio Converter, MP3 Converter                                            | `AudioContext` decoder, `lamejs` MP3 encoder              | `Float32Array` buffers        |
| `video.worker.ts`     | MP4 → MP3, Video → MP3                                                    | `mp4box`, WebCodecs `AudioDecoder`, `lamejs`              | `AudioData` chunks            |
| _Main Thread_         | — (every tool runs in a worker)                                           | —                                                         | —                             |

### Privacy Enforcement Strategy

| Protection Area            | Enforcement Mechanism                                  | Verification Method                                             |
| -------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| **Zero Data Exfiltration** | CSP `connect-src 'self'`                               | Browser blocks non-origin network requests                      |
| **Payload Interception**   | Strict HTTP check during E2E                           | `test/e2e.mjs` asserts 0 POST/PUT requests and 0 request bodies |
| **Third-Party Tracking**   | No analytics, self-hosted fonts                        | E2E suite verifies 0 third-party domain calls                   |
| **Memory Leak Prevention** | Explicit Object URL revocation (`URL.revokeObjectURL`) | Checked after download trigger / job disposal                   |

### Concurrency & Performance Model

- **Capability-Aware Concurrency**: Systems with ≥8 GB RAM and ≥4 CPU cores execute up to 2 concurrent worker tasks; mobile devices and constrained environments enforce sequential 1-up processing.
- **Heavy Pipeline Isolation**: High memory-weight operations (e.g. video decoding or large PDF parsing) acquire exclusive thread locks to prevent main thread frame drops.
- **Memory Streaming**: PDF → JPG page extraction streams generated JPEGs directly into `fflate` ZIP archives to minimize memory spikes.

### Failure Handling

| Scenario                   | Client Handling                                                                                                                           | User Impact                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Memory Ceiling Exceeded    | File intake validator rejects payload before conversion                                                                                   | Clear error indicating file exceeds size or page count limits        |
| Missing Audio Codec        | WebCodecs capabilities check fails gracefully                                                                                             | Informative prompt requesting unsupported media codec transcode      |
| Scanned PDF Input          | Text position check detects zero selectable text                                                                                          | Clear notification that scanned documents require OCR (out of scope) |
| Worker Crash / OOM         | Worker `onerror` handler captures exception and terminates pool                                                                           | Conversion fails isolatedly; main thread app remains stable          |
| HEIC Under the Shipped CSP | The image worker decodes with a WASM module, which the policy permits (`wasm-unsafe-eval`), and the asset is lazy with its size disclosed | A working conversion on the first visit, offline afterwards          |

---

## 5. Technical Specifications & Conversion Matrix

### Converter Matrix

| Tool                                         | Pipeline Engine                                                            | Fidelity Level           | Technical Constraints / Trade-offs                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Word → PDF**                               | `fflate` + OOXML parser → `jsPDF` + `autoTable`                            | High structural match    | WinAnsi font encoding (Latin script only); text boxes dropped; cell images and nested tables render, anything unrenderable is reported |
| **Excel → PDF**                              | SheetJS → sheet matrix → `jspdf-autotable`                                 | High table fidelity      | Formula values evaluated; charts and images omitted                                                                                    |
| **PDF → Word**                               | `pdfjs-dist` spatial heuristics (column gutter detection) → `docx` builder | Structural text recovery | Images omitted; bold/italic inferred from the resolved font name                                                                       |
| **PDF → JPG**                                | `pdfjs-dist` → `OffscreenCanvas` → `fflate` ZIP                            | High raster fidelity     | 50-page maximum cap; text converted to pixels                                                                                          |
| **JPG / Image → PDF**                        | `pdf-lib` image embedding                                                  | Native quality           | 1:1 image page dimensions or A4 fit; metadata stripped                                                                                 |
| **Merge PDF**                                | `pdf-lib` page copying                                                     | Lossless byte copy       | Form fields copied; complex interactive bookmarks flattened                                                                            |
| **Split PDF**                                | `pdf-lib` page extraction                                                  | Lossless byte copy       | Metadata preserved per extracted subset                                                                                                |
| **PDF page editor**                          | lazy `pdfjs-dist` thumbnails → `pdf-lib` write                             | Lossless page copy       | One document per job; page order is output order                                                                                       |
| **Watermark / Page numbers / Header-footer** | `pdf-lib` text layer                                                       | Content untouched        | Standard fonts only; image watermarks deferred                                                                                         |
| **Compress Image**                           | `createImageBitmap` → `OffscreenCanvas`                                    | Adjustable quality       | Canvas max dimension limit (16.7 MP auto-scale down)                                                                                   |
| **Image Converter**                          | Canvas `toBlob` re-encoding                                                | High visual fidelity     | Animated GIF converts to first frame; EXIF tags stripped                                                                               |
| **HEIC → JPG**                               | `libheif-js` WASM decode → canvas encode                                   | High color fidelity      | ~0.5 MB decoder downloaded lazily on the first HEIC job; Live Photos convert the primary image                                         |
| **MP4 / Video → MP3**                        | `mp4box` demuxer → WebCodecs → `lamejs`                                    | Selectable bitrate       | Requires browser audio codec support; 30-min clip limit                                                                                |
| **Audio / MP3 Converter**                    | `AudioContext` decode → `lamejs` encode                                    | Selectable 64–320 kbps   | Audio capped at 10 minutes and 200 MB decoded buffer; >2 channels summed to stereo                                                     |

### Architectural Design Decisions

- **jsPDF Block Layout vs. `window.print()`**: While `window.print()` offers superior typography, it requires interactive user dialogs, preventing batch processing, progress tracking, and ZIP delivery. Using `jsPDF` enables programmatic batching and background worker processing.
- **WebCodecs vs. FFmpeg WASM**: FFmpeg WASM binaries add 20–30 MB of bundle overhead. Leveraging native browser `WebCodecs` demuxing and decoding reduces initial download footprint to under 50 KB for media tools.

---

## 6. Trade-offs

| Decision                         | What it buys                                                                        | What it costs                                                             | How it is contained                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **100% Client-Side Processing**  | Absolute privacy, zero server costs, offline capability                             | Limited by client device CPU and RAM                                      | Conservative memory caps (25 MB file limit, 100 MB batch ceiling)                         |
| **Web Codecs over FFmpeg WASM**  | Minimal JS bundle size, fast startup                                                | Dependent on browser codec support                                        | Graceful error prompts on unsupported media codecs                                        |
| **`jsPDF` Document Engine**      | Programmatic PDF creation in workers without UI dialogs                             | Latin script (WinAnsi) font limit                                         | Explicit user feedback when non-Latin characters are detected                             |
| **Single Declarative Manifest**  | Unified routing, worker dispatch, and SEO metadata                                  | Rigorous compile-time validation required                                 | Build-time invariant checks assert manifest structure                                     |
| **Offline Service Worker Cache** | Instant repeat loads without internet connectivity                                  | Storage quota usage up to 50 MB                                           | Automatic LRU worker cache purging capped at 50 MB                                        |
| **CSP Without `'unsafe-eval'`**  | The exfiltration guarantee is enforced by the browser, not by trust in dependencies | Eval-based libraries are unusable, which ruled out the first HEIC decoder | Decoding moved to a WASM module the policy already permits, verified by an E2E conversion |

### What I would do differently at production scale

- Integrate **Tesseract.js WASM** for client-side OCR image text extraction.
- Implement **WebAssembly font subsetting** (HarfBuzz / FreeType) to expand PDF generation support for CJK and non-Latin scripts.
- Move HEIC decoding onto `WebCodecs` `ImageDecoder` where a browser ships one, so the WASM module is only the fallback.
- Leverage **WebGPU / WebCodecs hardware encoding** for client-side video transcoding beyond audio extraction.

---

## 7. Conclusion

Converty is built around one non-negotiable invariant: **zero bytes of user data ever leave the browser, and no server processes user files.**

The architecture achieves this through layered technical guarantees:

- **Web Workers** keep CPU-intensive tasks off the main thread to ensure smooth UI performance.
- **Strict Content Security Policy** mathematically guarantees zero outbound data transfer.
- **Declarative Manifest Spine** guarantees type-safe routing, worker loading, and options management.
- **Native Browser Engines (WebCodecs, `AudioContext`, Canvas)** replace heavy WASM binaries to maintain low network footprint.
- **Service Worker Precaching** converts the application into a resilient offline tool.
- **Result chaining** turns a finished conversion into the input of the next one, so editing a PDF stays inside the same session.

Converty demonstrates that web applications can deliver high-performance document and media processing without sacrificing user privacy or incurring backend operational costs.

### Further reading

- [`README.md`](https://github.com/ridwanmuh3/converty/blob/main/README.md) — Quick start and project overview
- [`ROADMAP.md`](https://github.com/ridwanmuh3/converty/blob/main/ROADMAP.md) — Architecture, manifest spine, and design phases
- [`src/lib/tools/`](https://github.com/ridwanmuh3/converty/tree/main/src/lib/tools) — Declarative tool manifest implementation

[Back to Projects](/projects/)

© 2026 Ridwan M. Raihan. All rights reserved.
---
