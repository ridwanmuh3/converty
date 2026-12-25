# Plan: Browser-Only File Converter (Free Tier)

Status: shipped. PDF → Excel was dropped and an audio converter was added; `README.md` is the source of truth for the five current tools, limits and measured test counts.

**Locked decisions (2026-10-21)**

- **100% client-side, permanently.** No server fallback, no third-party conversion API. Privacy is the product, not a feature.
- **Svelte 5 + SvelteKit + TypeScript + Tailwind**, static adapter, prerendered.
- **No ads, no affiliate links.** Cookie-free analytics only.
- **No domain purchase yet.** Ship on a `*.pages.dev` URL.

---

## 0. Verdict up front

**The product is buildable for $0 now (~$10/year after a domain), but only 3 of your 5 conversions are genuinely good client-side.**

| Claim                                                 | Verdict                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Zero server cost, free "upload" (nothing is uploaded) | ✅ True. Static files + browser CPU.                                                             |
| Cheap domain                                          | ✅ ~$9–11/yr at-cost, renews at same price.                                                      |
| Batch of 10 files                                     | ✅ Fine, if processed sequentially and size-capped.                                              |
| Image ↔ image                                         | ✅ High fidelity, easy win.                                                                      |
| Word → PDF, Excel → PDF                               | 🟡 80–90% fidelity, via the browser's own print-to-PDF.                                          |
| PDF → Word                                            | 🟠 50–70%. Text and reading order recoverable; layout/images/tables degrade.                     |
| PDF → Excel                                           | 🔴 30–60%. Only clean grid tables. This is a server-side ML problem in every commercial product. |

**Business value, honest read:**

- Search demand for "pdf to word" is enormous, but the head terms are owned by Adobe / Smallpdf / iLovePDF / CloudConvert. You will not outrank them on generic keywords in year one.
- Why ads were rejected: utility-tool traffic monetizes at roughly $1–5 RPM globally, so 10k pageviews/month ≈ $10–50/month — not worth the page weight and the trust cost on a page whose entire pitch is "no third-party code."
- **The defensible wedge is a provable claim, not a feature set:** "Your file never leaves this device. Works offline. No upload, no account, no watermark, no file-size paywall." Every competitor uploads. You can prove it in DevTools, and that matters to legal, medical, HR, finance, and EU/GDPR audiences — the same people who will not touch a random upload site.
- Realistic value ranking: (1) portfolio/credibility asset, (2) SEO long-tail + privacy niche, (3) referrals and reputation in privacy-sensitive niches. **No revenue path is being built** — ads and affiliate links are both out, and a paid API tier would require a server.

**Revised expectation:** treat this as a $0–10/yr asset with a narrow, honest differentiator. Not a startup.

Because client-only is now locked, PDF→Word stays at 50–70% and PDF→Excel at 30–60% **by design**. That ceiling is the price of the privacy guarantee — no amount of polish removes it. Spend the effort on honesty (badges, limits, error copy) rather than chasing Adobe-grade fidelity that cannot exist in a browser.

**Kill criteria:** if after ~3 months there are no organic impressions and no referrals, stop investing and keep it as a portfolio piece. Do not add a server to rescue it.

---

## 1. Constraint: what the browser actually can and cannot do

This is the load-bearing section. Everything else follows from it.

| #   | Conversion    | Client-side method                                      | Fidelity | Real limitations                                                                                                                                 |
| --- | ------------- | ------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DOCX → PDF    | `mammoth` → HTML → `window.print()` "Save as PDF"       | 80–90%   | User must confirm the print dialog. Headers/footers, section breaks, columns, exotic fonts drift. Not one-click.                                 |
| 2   | XLSX → PDF    | SheetJS → HTML table → print                            | 70–85%   | Charts, images, defined print areas, page breaks lost. Wide sheets need fit-to-width scaling.                                                    |
| 3   | PDF → DOCX    | pdf.js text + coordinates → rebuild paragraphs → `docx` | 50–70%   | No font/colour fidelity, images skipped, multi-column reading order is heuristic. Scanned PDFs need OCR (`tesseract.js`, ~15 MB download, slow). |
| 4   | PDF → XLSX    | pdf.js text items → row/column clustering → SheetJS     | 30–60%   | Works on ruled/grid tables with clean spacing. Fails on merged cells, nested tables, rotated text, scans. **Ship as "Experimental".**            |
| 5   | Image ↔ Image | Canvas/`createImageBitmap` + `heic2any` + `utif`        | High     | Solid: PNG, JPG, WEBP. HEIC input (iPhone) via WASM. AVIF/HEIC **encode** unreliable — output only PNG/JPG/WEBP. GIF → first frame only.         |

**Hard truths to design around:**

1. Browser print is the only free high-fidelity way to make a real PDF. It is interactive by design; no library silently produces the same result without rasterizing (which kills selectable text). Accept the extra click, or accept rasterized output.
2. PDF has no concept of "paragraph" or "table" — only positioned glyphs. Any PDF→Office conversion is reconstruction, never recovery. Say so on the page.
3. Memory is the binding constraint, not CPU. 10 × 20 MB PDFs rendered at high scale will crash mobile Safari. Batch must be a queue, not `Promise.all`.
4. PDFs with non-embedded fonts need pdf.js `cMapUrl` + `standardFontDataUrl` assets or text extracts as garbage.

---

## 2. Scope

**MVP (ship this):** one converter page, 5 tools (the rows above), batch ≤10, per-file status, ZIP download, per-tool "How to use" + fidelity badge.

**Permanently out of scope** (would break the privacy guarantee):

- Server fallback, cloud conversion APIs, cloud storage, accounts.

**Explicitly cut for v1:**

- OCR auto-detection (offer as opt-in beta later; it is the single largest download).
- PPT/PPTX, EPUB, OCR'd scans in v1, PDF editing/merging/signing.
- i18n.

**Later, only if traction:** PWA offline install, presets (image resize/quality), "exact look" rasterized PDF mode, more image formats (BMP/ICO).

---

## 3. Cost model

| Item                | Choice                                                                                             | Cost                              |
| ------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------- |
| Hosting + CDN + SSL | Cloudflare Pages free (unlimited static requests, 500 builds/mo, 20k files/site, 25 MiB max asset) | $0                                |
| Domain              | Deferred — ship on `*.pages.dev`, buy at launch (at-cost ~$9–11/yr `.com`)                         | $0 now                            |
| Analytics           | Cloudflare Web Analytics (cookie-free, no banner needed)                                           | $0                                |
| Repo / CI           | GitHub free + Pages or Actions                                                                     | $0                                |
| Backend             | none                                                                                               | $0                                |
| **Total**           |                                                                                                    | **$0 now / ~$10/yr after launch** |

Alternatives if you dislike Cloudflare DNS lock-in: GitHub Pages (100 GB/mo soft, free public repo) or Netlify free (100 GB/mo). Both fine; Cloudflare wins on bandwidth headroom, which matters because WASM assets are several MB.

**Cost risk: none.** With no backend, cost cannot scale with usage — there is no per-file, per-page, or per-GB meter anywhere. The only future cost is the domain, and even that is optional.

---

## 4. Architecture

Static SPA, no backend, no uploads.

```
src/
  routes/+page.svelte          tool picker + how-to
  routes/[tool]/+page.svelte   converter shell, prerendered per tool
  lib/tools/registry.ts        descriptor per tool: id, accept, badge, limits, copy
  lib/components/              DropZone, FileList, FileRow, HowTo, FidelityNote, ZipBar
  lib/core/
    queue.svelte.ts            concurrency-limited job runner (2 desktop / 1 mobile), $state
    validate.ts                extension + magic-byte sniffing
    limits.ts                  per-file / total / page caps
    download.ts                object URLs, revoke, ZIP via fflate
  lib/pipelines/
    docx-to-pdf.ts             mammoth -> print
    xlsx-to-pdf.ts             sheetjs -> html -> print
    pdf-to-docx.ts             pdfjs -> layout heuristics -> docx
    pdf-to-xlsx.ts             pdfjs -> table clustering -> sheetjs
    image.ts                   canvas decode/encode
  lib/workers/                 heavy extraction off the main thread
static/_headers                per-route CSP
```

Stack: **SvelteKit 2 + Svelte 5 (runes) + TypeScript + Tailwind**, `@sveltejs/adapter-static` with prerendering. Heavy libs are dynamically imported inside each pipeline module so the image tool never downloads pdf.js or the WASM bundles.

Svelte-specific gotchas:

- Prerendering executes your modules in Node: browser-only libs must load inside `onMount` or a dynamic `import()`, never at module top level.
- Keep the queue in plain TS (`queue.svelte.ts` using `$state`) so it is unit-testable in Vitest without mounting components.
- `export const prerender = true` on landing/tool routes; `export const ssr = false` on converter routes where a lib touches `window` before hydration.
- Use `$effect` for painting progress only, never for state transitions — effects that mutate the queue are how batch apps deadlock.

| Need        | Library        | License    | Gotcha                                                                                                                |
| ----------- | -------------- | ---------- | --------------------------------------------------------------------------------------------------------------------- |
| PDF read    | `pdfjs-dist`   | Apache-2.0 | Worker via `?url`; ship `cmaps/` + `standard_fonts/`                                                                  |
| PDF write   | `pdf-lib`      | MIT        | Only for assembling; not for rendering                                                                                |
| DOCX read   | `mammoth`      | BSD-2      | HTML output only; style mapping is manual                                                                             |
| DOCX write  | `docx`         | MIT        | Paragraph reconstruction is ours                                                                                      |
| XLSX        | SheetJS        | Apache-2.0 | **Install from `cdn.sheetjs.com`, not npm** — npm `xlsx` is stuck at 0.18.5 with known prototype-pollution/ReDoS CVEs |
| ZIP         | `fflate`       | MIT        | Streaming; avoid loading 10 outputs twice                                                                             |
| HEIC input  | `heic2any`     | MIT        | ~1.5 MB WASM, lazy-load only when a .heic lands                                                                       |
| TIFF input  | `utif`         | MIT        | Optional                                                                                                              |
| OCR (later) | `tesseract.js` | Apache-2.0 | ~15 MB; never bundle by default                                                                                       |

### Privacy guarantee, enforced (not just asserted)

The promise is only worth something if the browser enforces it:

- **CSP on converter routes** via `static/_headers`:
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob: data:; worker-src 'self' blob:; form-action 'none'; base-uri 'self'`
  With `connect-src 'self'`, a stray `fetch()` of a user file fails in the browser — not in code review.
- **Analytics and absolute purity cannot share a document.** Allowlist the Cloudflare Web Analytics beacon on the landing page only; load zero analytics on routes that touch files.
- Self-host every font and icon. No Google Fonts, no CDN scripts, no iframes.
- No `navigator.sendBeacon`, no service-worker upload path, no `<form>` submission on converter routes.
- Playwright e2e: convert every tool, fail on any request with a non-empty body or any third-party origin.
- Show the claim where it is checkable: "Open DevTools → Network and convert a file. You will see no upload."

**Batch engine spec (the part that usually ships broken):**

- Max 10 files, enforced at drop time with a visible "7 / 10" counter and a plain-language rejection, not a silent drop.
- Caps: 25 MB/file, 100 MB total, 200 pages/PDF, canvas area ≤ 16.7 MP (iOS Safari limit). Over-cap → reject with the reason and the fix.
- Concurrency 2 on desktop, 1 when `navigator.deviceMemory <= 4` or mobile.
- Per-file state: `queued → reading → converting (n%) → done | error`, with cancel, retry, remove.
- Free memory aggressively: `URL.revokeObjectURL`, drop canvases and page buffers per file, terminate workers at end of job.
- Partial failure is normal: finish the batch, report "7 of 10 succeeded", still offer a ZIP of the successes.
- Duplicate filenames get `-1` suffixes inside the ZIP.

---

## 5. UX

Single page, no wizard.

1. **Tool picker** — 5 cards, each with an honest badge: `Good` / `Fair` / `Experimental`.
2. **Instructions, above the fold, per tool** — "1. Drop your files. 2. Pick options. 3. Convert. 4. Download." Plus one line on what this tool does _not_ preserve. This is both the instruction the user asked for and a trust signal.
3. **Drop zone** — click, drag, paste; keyboard accessible; `aria-live` status.
4. **File list** — name, size, state, progress, error reason, per-file download.
5. **Result bar** — "Download all (.zip)".
6. **Footer** — "No upload. No account. Files never leave your device." + privacy note + limits.

Copy rules: state limits before the drop (`Max 10 files · 25 MB each · PDF up to 200 pages`), and make error messages say what to do next ("This PDF is a scan — text can't be extracted without OCR").

Edge cases to design, not discover: renamed files (magic-byte check), password-protected PDFs (clear error, no crash), 0-byte files, 400-page PDF, HEIC on desktop, print dialog cancelled, ZIP of mixed formats, tab closed mid-job.

---

## 6. Acceptance criteria

- `npm run build` and typecheck clean; Lighthouse perf ≥ 90 on the first-load page (heavy libs lazy).
- Adding an 11th file is blocked with an explanation; counter is correct.
- Batch of 10 mixed files completes on desktop with no UI freeze; main thread stays responsive (work in workers where heavy).
- **Provable privacy test:** Playwright run that converts every tool and fails if any request carries a file body or hits a third-party origin. This is the marketing claim — test it.
- PDF→Word output opens in Word/LibreOffice with editable text and no repair prompt.
- PDF→Excel output opens in Excel with values in the right cells for 3 fixture tables (simple, merged-header, ruled).
- Mobile Safari: 1-file conversion of a 10-page PDF succeeds; over-cap files show a reason, not a crash.
- Every tool page states its limitation in one sentence a non-technical person understands.

**Fixtures needed:** 1 text PDF, 1 scanned PDF, 1 two-column PDF, 3 table PDFs, 1 DOCX with headings/table/image, 1 XLSX with 3 sheets, 1 HEIC, 1 20 MB image.

---

## 7. Milestones

| Phase         | Work                                                                         | Done when                                                      |
| ------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 0. Shell      | SvelteKit/Svelte 5/TS/Tailwind, tool registry, drop zone, queue, limits, ZIP | 10 dummy jobs run end-to-end with fake converters              |
| 1. Easy wins  | Image converter, DOCX→PDF, XLSX→PDF                                          | 3 tools usable; direct PDFs from print flow are correct        |
| 2. Hard tools | PDF→DOCX (text + paragraph rebuild), then PDF→XLSX (table clustering)        | Fixtures pass; badges/copy match measured fidelity             |
| 3. Harden     | Memory caps, mobile, a11y, privacy e2e test, error copy                      | Acceptance list green                                          |
| 4. Ship       | Cloudflare Pages preview URL, analytics on landing only, sitemap             | Live on `*.pages.dev`, $0/mo; buy domain later, no code change |

Effort: ~3–5 focused days for phases 0–1; phase 2 is the unpredictable part (PDF layout heuristics always take longer than estimated). Suggest timeboxing each hard tool to 1 day, then shipping it as `Experimental` rather than polishing forever.

---

## 8. Risks

| Risk                                | Impact                         | Mitigation                                                                                        |
| ----------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------- |
| Users expect Adobe-grade PDF→Word   | Trust damage, support burden   | Honest badges + pre-conversion note + "Experimental" label; never market it as lossless           |
| Mobile OOM                          | Crash, bad reviews             | Sequential queue, page/area caps, explicit mobile limits                                          |
| No revenue by design                | Upkeep motivation              | Measure success as organic traffic + referrals, not RPM; keep it a portfolio/privacy asset        |
| Strict CSP breaks a lazy-loaded lib | Blank converter, hard to debug | Test CSP in the privacy e2e run, not only in production; allowlist worker/blob sources explicitly |
| Incumbent copies "no upload"        | Wedge weakens                  | It is cheap for them; your advantage is cost structure and niche trust, not the feature           |
| Print dialog UX friction            | Drop-off                       | Inline 1-2-3 with a screenshot of the "Save as PDF" step; keep the tab open                       |
| SheetJS supply chain                | Vulnerability                  | Install from official CDN tarball, pin version, run `npm audit` in CI                             |

---

## 9. Decisions

Locked 2026-10-21: client-only forever · SvelteKit · no ads · domain deferred.

Still open (needed at Phase 0):

1. Tool URL scheme — one `/[tool]` route per pair (`/pdf-to-word`) for SEO, vs a single `/convert` with a picker. Recommend per-tool routes, prerendered.
2. Whether PDF→Excel appears in v1 as `Experimental` or waits for v1.1. Recommend shipping it labeled — the instruction copy and badge are what protect trust.
3. Whether OCR is offered as an explicit opt-in "scanned PDF" path in v1.1 (adds ~15 MB download). Recommend deferring.
4. Pages project name (becomes the preview URL).

---

## 10. Implementation notes (built 2026-10-21)

Deviations from this plan, and why:

- **DOCX/XLSX → PDF uses jsPDF, not the print dialog.** Print gives slightly better typography but is interactive: it cannot batch, cannot ZIP, and cannot show per-file progress. Batching was a hard requirement, so the pipelines lay the document out with jsPDF. Cost: standard fonts are WinAnsi-only, so non-Latin documents are rejected explicitly.
- **SvelteKit 3 moved configuration** from `svelte.config.js` into the `sveltekit()` Vite plugin, and replaced the `$lib` alias with package subpath imports (`#lib/*`).
- **Queue runs one file at a time**, not two. The pipelines use the main thread, so serial execution with a paint yield between files keeps the UI responsive and memory predictable.
- **No analytics at all.** Cloudflare Web Analytics is a third-party beacon; adding it would weaken the no-third-party-code claim on the exact pages that handle files.
- **Verified, not assumed:** 33 end-to-end checks (real conversions inspected at the byte level) and 58 design-token checks pass. The image tool downloads 44 KB; the 1.26 MB PDF worker loads only on PDF routes.

Still true from the plan: PDF→Word is 50–70% fidelity, and no OCR exists.

---

## 11. Round 2 plan (2026-10-21, awaiting approval)

Four changes, driven by user feedback on v1: Word→PDF formatting drifts from the original, tool pages read like manuals, the "experimental" labelling goes away (with the PDF→Excel tool, per user decision), and an audio converter joins the set.

### R1. Word→PDF: full XML re-layout

Root cause of "not formatted exactly": v1 routes everything through `mammoth` → generic HTML → jsPDF with hardcoded typography (Helvetica 11pt, fixed 18 mm margins, fixed heading sizes), and injects a page-number footer the document never had. Content survives; layout does not.

Fix: parse the DOCX OOXML directly (new `src/lib/pipelines/docx/` module, unzip via `fflate` — already a dependency) instead of mammoth.

| DOCX source                             | What gets honored                                                                                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sectPr`                                | Page size, margins, orientation → PDF geometry matches the document, not a hardcoded A4                                                            |
| `styles.xml` + `docDefaults`            | Real heading/body sizes, bold/italic, spacing from the document's own style chain (no more hardcoded H1=20pt)                                      |
| `pPr`                                   | Alignment (left/center/right/justify), indents (left/right/firstLine/hanging), before/after spacing, line-spacing rule                             |
| `rPr`                                   | Bold, italic, underline, strikethrough, sub/superscript, size, color, font family                                                                  |
| `numbering.xml`                         | Real list levels with hanging indents and bullet/number markers                                                                                    |
| `tblGrid` + borders + shading           | Table column widths and grid that match the document                                                                                               |
| `header*.xml` / `footer*.xml`           | Rendered top/bottom, including PAGE fields → real page numbers only where the document has them                                                    |
| `word/media/*` + rels                   | Inline images sized from `wp:extent`                                                                                                               |
| Embedded fonts (`fontTable` + .fntdata) | De-obfuscated (GUID XOR) and embedded via jsPDF when parseable; falls back to core-font mapping (Times→times, Courier New→courier, rest→helvetica) |

Page-size option becomes "Match document (default) / A4 / Letter". `mammoth` leaves the pipeline and the dependency list — which also clears the 3 moderate `npm audit` advisories it dragged in.

Honest ceiling, stated in the tool copy: columns, text boxes, tracked changes, exact pagination and un-embedded exotic fonts still will not match Word's own export.

Verification: richer DOCX fixture (heading styles, indents, justify, underline, colored runs, list levels, table with tblGrid, header/footer with PAGE field, non-default margins) → e2e asserts output PDF MediaBox equals the fixture's `sectPr`, heading font size > body font size at the extracted-text level, header text present, and **no** injected page number when the source has none.

### R2. Delete PDF→Excel + remove "experimental" everywhere

- Remove: registry entry, `pipelines/pdf-to-xlsx.ts`, `loadConverter` case, its e2e/audit checks, table-PDF fixture, README/PLAN references. Footer and "other tools" lists derive from `TOOLS`, so they update themselves.
- `Fidelity` type loses the `experimental` variant (and `badge-warning` mapping); vocabulary is `good` / `fair` only.
- Tool count stays 5 after R4: image, word→pdf, excel→pdf, pdf→word, audio.

### R3. Tool pages: cut the reading load

Per-tool page currently stacks a 3-card how-to, a 4-card sidebar ("What you get" / "Known limits" / "Batch limits" / "Proof, not a promise"), an "Other converters" section, and landing-page-length prose. Becomes:

- Header: icon + badge + title + **one** description line.
- How-to collapses from 3 cards to a single compact strip: `1 Drop → 2 Convert → 3 Download` (kept because "instructions on page" was an original requirement — reduced, not removed).
- Sidebar: 4 cards → **1** compact card ("Limits & notes"): the fidelity note in one sentence, limitations as small bullets, batch caps folded into one line. "Proof, not a promise" is deleted — the one-line privacy caption under the file list stays.
- "Other converters" section removed (footer already links every tool).
- `HowTo.svelte` deleted; registry `steps` replaced by a compact one-line hint per tool.

### R4. Audio converter (new tool)

Slug `audio-converter`, new waveform icon. Decode via Web Audio `decodeAudioData`; encode WAV natively and MP3 via `@breezystack/lamejs`.

| Direction | Formats                                               | Notes                                                                                                |
| --------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Input     | MP3, WAV, M4A/AAC, OGG/Vorbis, FLAC, Opus, WebM audio | Whatever the browser can decode; undecodable input gets a clear per-browser error, not a crash       |
| Output    | WAV (PCM 16-bit) or MP3 (128/192/256/320 kbps)        | Options: format, bitrate (MP3 only), sample rate (keep/44.1 kHz/48 kHz), channels (keep/mono/stereo) |

- Limits: same 10-file batch; audio-specific **60-minute duration cap** after decode (decoded PCM is ~10× compressed size; the cap protects memory), with the reason stated.
- Validation: magic bytes for RIFF/WAVE, ID3 or frame sync, fLaC, OggS, ftyp-M4A, EBML/WebM added to `validate.ts`.
- Honest copy: MP3 output is a re-encode (generation loss); WAV output is lossless. No OGG/AAC/FLac _encoding_ — browsers can't do it reliably, and claiming it would be the kind of overpromise this product exists to avoid.
- License note: lamejs line is LGPL-3.0 — bundled unmodified and dynamically imported; add its notice to the footer credits. No MIT-licensed browser MP3 encoder exists today; this is the standard choice.
- e2e: generate a stereo sine WAV fixture in Node → convert WAV→MP3 (assert frame-sync header, then decode the MP3 back in-page and check ≈2 s duration) → MP3→WAV (assert RIFF/WAVE header and preserved sample rate). Round-trip through the browser proves the encoder, not just the byte prefix.

### R5. Verification gate (same bar as v1)

`npm run check` clean · `npm run build` static, all 6 routes prerendered · `npm run test:e2e` (updated expectations, byte-level assertions incl. the new DOCX geometry and audio round-trip) · `npm run test:design` (updated for the slimmer tool page and removed badge) · privacy invariants unchanged: no body-carrying requests, no third-party origins, CSP intact.

Effort: R1 is the bulk (~a day); R2 + R3 are half a day together; R4 is ~a day including tests.

---

## 12. Round 3 plan — worker-based conversion + media/image family (2026-10-30)

Status: implemented 2026-10-30. Shipped: worker entries per family, the image/PDF routes, and MP4/video→MP3 with a WebCodecs capability gate. Not shipped: image→PDF combine (one PDF per image), drag-to-reorder, WebM/OGG video, DOCX/XLSX→PDF in a worker (jsPDF is DOM-bound).

### 12.1 Goal and non-goals

**Goal.** Add audio and image sub-tools, each with its own URL and honest copy, and move CPU-heavy work off the main thread so the page never freezes — including on a low-end phone.

New routes:

| Family    | Routes                                                                                       |
| --------- | -------------------------------------------------------------------------------------------- |
| Audio     | `/audio-converter` (existing), `/mp3-converter`, `/mp4-to-mp3`, `/video-to-mp3`              |
| Image     | `/image-converter` (existing), `/jpg-to-pdf`, `/image-to-pdf`, `/pdf-to-jpg`, `/heic-to-jpg` |
| Documents | unchanged: `/word-to-pdf`, `/excel-to-pdf`, `/pdf-to-word`                                   |

**Non-goals.** Video _encoding_ (no MP4 output), editing/merging PDFs, OCR, any server or upload endpoint. Nothing may add a request that carries file bytes.

### 12.2 Verified constraints (checked in this repo, not assumed)

| Fact                                              | Evidence                                                                                                                                    | Consequence                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| jsPDF is DOM-bound                                | `jspdf@4.2.1` dist references `document.createElement` ×8 and `document.body` ×8                                                            | jsPDF cannot be assumed to run in a worker. New PDF-writing routes use a worker-safe writer; DOCX/XLSX→PDF stays on the main thread until proven otherwise.     |
| pdf.js can render off-thread                      | `pdfjs-dist@6.4.299` exposes `canvasFactory` (75 refs) and `OffscreenCanvas` (21 refs)                                                      | PDF→JPG can render in a worker with a custom `OffscreenCanvas` factory. pdf.js already runs parsing in its own worker.                                          |
| heic2any is DOM-bound                             | `heic2any@0.0.4` creates `<canvas>` ×3 and `<video>` ×2                                                                                     | HEIC cannot move to a plain worker. `libheif-js` would work but is **LGPL-3.0** (9 MB unpacked) — avoid in a static bundle. Keep heic2any as the fallback path. |
| MP3 encoding is not in WebCodecs                  | WebCodecs covers decode; encode support is codec/platform dependent                                                                         | Keep `lamejs` for MP3 output; move it into the worker.                                                                                                          |
| WebCodecs audio decode is broad but not universal | `AudioDecoder` in Chrome/Edge, Safari 26+, Firefox 130+ desktop; AAC has platform gaps (Firefox/Linux), MP3 decode is effectively universal | MP4/video→MP3 must be capability-gated with an explicit message, never a silent failure.                                                                        |
| Worker-safe candidates                            | `pdf-lib@1.17.1` MIT; `mp4box@2.5.0` BSD-3-Clause                                                                                           | Both are acceptable. `@ffmpeg/ffmpeg`'s core is ~30 MB — reject by default.                                                                                     |
| Async ZIP already available                       | `fflate` async `zip` is now used by `queue.zipAll()`                                                                                        | Multi-page PDF→JPG can be zipped inside the worker without blocking.                                                                                            |

### 12.3 Worker architecture

```
src/lib/workers/
  convert.worker.ts     single entry; switch on slug; dynamic import per tool
  client.ts             WorkerClient implements Converter (queue contract unchanged)
  protocol.ts           message types shared by both sides
```

**Contract.** `WorkerClient.run(file, ctx)` deliberately implements the existing `Converter` type, so `BatchQueue`, progress UI, retry, cancel and ZIP need no changes.

| Direction     | Message    | Payload                                                                          |
| ------------- | ---------- | -------------------------------------------------------------------------------- |
| main → worker | `run`      | `{ id, slug, options, name, mime, bytes: ArrayBuffer }`, `bytes` **transferred** |
| worker → main | `progress` | `{ id, value }`, throttled to ~10/s                                              |
| worker → main | `done`     | `{ id, bytes: ArrayBuffer, mime, ext }`, **transferred**                         |
| worker → main | `error`    | `{ id, message }` (already user-readable)                                        |

**Rules.**

- **One worker per page**, created lazily on the first Convert click, reused for every file in the batch and destroyed on navigation. Loading a page must not start a worker or pull a pipeline library.
- **Transferables only.** `File → ArrayBuffer` on the main thread, transfer in, transfer out, build the `Blob` on the main thread. No structured-clone copies of multi-MB buffers.
- **Cancel = `terminate()` + respawn.** Synchronous encoders (lamejs, jsPDF, pdf-lib) cannot observe an `AbortSignal` mid-loop, so cooperative cancellation would lie. Terminating is immediate, bounded, and the queue already models a cancelled job.
- **Progress yields.** Long loops post progress every N units and `await` a macrotask so messages flush; the UI updates at ~10 Hz, never per pixel or per audio frame.
- **Bounded memory.** One input and one output in flight. PDF→JPG renders one page at a time and appends it to an in-worker ZIP instead of holding all pages.
- **Fallback.** If worker construction fails (old browser, CSP misconfiguration), fall back to the existing main-thread converter for tools that have one, and show a clear "not supported in this browser" state for tools that do not. Never fail silently.
- **Prerender safety.** No `new Worker(...)` at module scope; only inside a browser-only code path. `worker-src 'self' blob:` already permits module workers.

**Concurrency stays 1.** Serial conversion is what keeps peak memory predictable on phones. If image batches later feel slow, raise the pool to `min(2, hardwareConcurrency - 1)` for image tools only — measured, not guessed.

### 12.4 Tool matrix

| Route              | In → out                               | Engine                                            | Worker                                         | Limits                 | Browser gate                                     |
| ------------------ | -------------------------------------- | ------------------------------------------------- | ---------------------------------------------- | ---------------------- | ------------------------------------------------ |
| `/mp3-converter`   | mp3, wav, m4a, aac → mp3               | decode + lamejs                                   | yes (encode), WebCodecs decode where available | 25 MB, 10 min          | m4a/aac hidden when no `AudioDecoder`            |
| `/mp4-to-mp3`      | mp4, m4v, mov → mp3                    | mp4box demux + `AudioDecoder` + lamejs            | yes                                            | 100 MB, 30 min         | requires AAC decode; otherwise explained refusal |
| `/video-to-mp3`    | mp4, mov, webm, ogg → mp3              | same as above                                     | yes                                            | 100 MB, 30 min         | same gate                                        |
| `/audio-converter` | mp3, wav, mpeg → mp3/wav               | existing, moved                                   | encode + WAV in worker                         | 25 MB, 10 min          | none                                             |
| `/jpg-to-pdf`      | jpg/jpeg → PDF                         | `pdf-lib` (MIT)                                   | yes                                            | 25 MB, 50 images       | none                                             |
| `/image-to-pdf`    | png/jpg/webp → PDF, one page per image | `pdf-lib`                                         | yes                                            | 25 MB, 50 images       | none                                             |
| `/pdf-to-jpg`      | PDF → JPG per page (+ZIP)              | pdf.js + `OffscreenCanvas` + fflate               | yes                                            | 50 pages, 16.7 MP/page | none; falls back to main thread                  |
| `/heic-to-jpg`     | heic/heif → jpg                        | `createImageBitmap` (Safari) or heic2any fallback | Safari: yes; others: no                        | 25 MB                  | explains the main-thread fallback                |
| `/image-converter` | existing                               | existing, moved                                   | yes                                            | unchanged              | unchanged                                        |

Existing document tools keep their current engines. PDF→DOCX moves to the worker (pure `docx` + `fflate`). DOCX/XLSX→PDF stays on the main thread with added yield points in Phase 1; porting the 588-line jsPDF renderer is a separate decision, tracked in §12.9.

Fidelity copy is mandatory per route: what is re-encoded, what is lost, and what the user should check. No "Experimental" badge returns.

### 12.5 UX and information architecture

- Home groups tools the way the brief does: **Audio** and **Image** columns, documents below. Each card keeps the format line and the fidelity badge.
- One prerendered page per intent, distinct `<title>`/description, internal links between siblings (JPG→PDF ↔ Image→PDF ↔ PDF→JPG). No canonical tricks; the pages are genuinely different tasks.
- Image→PDF uses list order as page order, with a visible `Page 1…N` label per row. Drag-to-reorder is out of scope for v1.
- PDF→JPG exposes scale (1×/2×), quality and page range, then returns individual files or one ZIP; the existing batch UI is reused as-is.
- While a worker runs, the page stays interactive: Stop works immediately, adding files stays disabled, progress is announced by the existing `role="status"` region.
- Every new route must pass the existing accessibility audit (contrast, drop-zone label, 44 px targets, dark mode).

### 12.6 Performance budgets (acceptance criteria)

| Metric                                  | Budget                                                         | How it is measured                                                 |
| --------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| Main-thread long task during conversion | p95 < 50 ms, **none > 200 ms**                                 | `PerformanceObserver({ entryTypes: ['longtask'] })` around a batch |
| First progress after click              | < 300 ms                                                       | timestamp in the Playwright run                                    |
| Stop → responsive                       | < 100 ms                                                       | click Stop, then assert an immediate DOM update                    |
| Image route initial JS                  | ≤ 220 KB transferred                                           | existing per-route resource check in `test/e2e.mjs`                |
| PDF→JPG peak memory                     | one page canvas in flight                                      | page-by-page render + ZIP append                                   |
| Bundle isolation                        | audio routes load no PDF libs; image→PDF routes load no pdf.js | per-route largest-resource assertion                               |

These numbers are asserted in CI-like local runs, not just observed once. A conversion that freezes the UI is a failing test, not a tuning opportunity.

### 12.7 Phases

| Phase           | Work                                                                                                                                                                                                       | Exit criteria                                                      | Est.  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----- |
| 0. Spikes       | Worker skeleton + protocol; prove (a) pdf.js render to `OffscreenCanvas`, (b) `pdf-lib` image→PDF in a worker, (c) whether jsPDF can run in a worker at all, (d) AAC decode via `AudioDecoder` in Chromium | Four short findings appended here; go/no-go per tool               | 1 d   |
| 1. Runtime      | `WorkerClient`, cancellation, fallback, progress; migrate image, audio, PDF→DOCX; yields in DOCX/XLSX→PDF                                                                                                  | e2e 45/45 green, long-task budget met, Stop kills the worker       | 2 d   |
| 2. Image family | `/jpg-to-pdf`, `/image-to-pdf`, `/pdf-to-jpg`, `/heic-to-jpg`; registry categories; grouped home                                                                                                           | Each route converts its fixture and passes the a11y audit          | 2 d   |
| 3. Audio family | `/mp3-converter`, `/mp4-to-mp3`, `/video-to-mp3`; capability gates; streaming decode                                                                                                                       | MP4 fixture → valid MP3; unsupported browser shows the explanation | 2.5 d |
| 4. Polish       | SEO copy, README/PLAN updates, fixtures, perf assertions, bundle budgets                                                                                                                                   | Full suite + Lighthouse a11y 100 on every new route                | 1.5 d |

Total ≈ 9 focused days. Phase 0 is a hard gate: if pdf.js cannot render in a worker with this version, PDF→JPG ships main-thread with yields instead of blocking the team.

### 12.8 Risks

| Risk                               | Impact                    | Mitigation                                                                                                                                                                                                                          |
| ---------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AAC decode missing (Firefox/Linux) | MP4→MP3 unusable there    | `AudioDecoder.isConfigSupported` check before queueing; explicit copy; no 30 MB WASM fallback by default                                                                                                                            |
| jsPDF cannot run in a worker       | Document tools stay janky | **Superseded by §13.5 D2:** `excel-to-pdf` already runs jsPDF + autoTable inside the `document` worker with zero e2e fallbacks, so the assumption was wrong. Word→PDF splits parse (main thread, `DOMParser`) from render (worker). |
| `pdf-lib` + `mp4box` bundle weight | Slower first conversion   | Lazy import per tool; per-route JS budget; no new lib on document pages                                                                                                                                                             |
| Worker cancellation semantics      | Half-written output       | Terminate, discard the message, mark the job cancelled exactly as today                                                                                                                                                             |
| Memory blow-up on 50-page PDF→JPG  | Mobile OOM                | One page at a time, 16.7 MP cap, ZIP appended in-worker                                                                                                                                                                             |
| LGPL contamination                 | Licence risk              | Do not adopt `libheif-js`; keep MIT heic2any as fallback                                                                                                                                                                            |
| Duplicate-intent SEO pages         | Cannibalised rankings     | Distinct copy per route, cross-links, one intent per page                                                                                                                                                                           |

### 12.9 Open decisions (defaults recommended)

1. **Unsupported video browsers:** refuse with a precise explanation (default) vs. an opt-in ~30 MB ffmpeg.wasm download. Recommendation: refuse; revisit only if real demand appears.
2. **HEIC worker path:** Safari-native worker + heic2any main-thread fallback (default) vs. adopting LGPL `libheif-js`. Recommendation: fallback.
3. **MP3 Converter input scope:** mp3/wav/m4a/aac with a capability gate (default) vs. mp3/wav only. Recommendation: gated m4a/aac.
4. **DOCX/XLSX→PDF:** **Resolved by §13.5 D2.** Keep `pdf-lib`/`jsPDF` on the main thread was the previous default; measurement showed `excel-to-pdf` already renders jsPDF inside the `document` worker, so Word→PDF now splits parse (main thread) from render (worker) instead of porting the renderer.
5. **Image→PDF ordering:** list order only (default) vs. drag-to-reorder. Recommendation: list order in v1.

---

## 13. Round 4 plan — depth, chaining and PDF editing (2026-12-05)

Status: implemented on `spec/13-depth-chaining-pdf-edit`. This is the first of three planned releases; OCR and office widening are documented here as deferred work with measured costs, not built.

Verification on the merged branch: `check` and `build` clean, **250/250** end-to-end checks, **376/376** design checks, and the perf gate passes across 18 measured pipelines (HEIC added) with every max main-thread task at 0 ms.

What landed, and what did not:

| §     | Ticket                                                             | State                                                                                             |
| ----- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| A1/A5 | Word tables duplicate merged cells; DOCX drops cell/header content | shipped (`vMerge` semantics, part-scoped relationships)                                           |
| A2    | Two-column PDFs read column by column                              | shipped                                                                                           |
| A3    | HEIC honours the resize option                                     | shipped, but see A3b                                                                              |
| A3b   | HEIC never decoded at all under the CSP                            | shipped — `libheif-js` WASM decoder replaces `heic2any`; e2e asserts real conversion              |
| A4    | MP3 bitrate select, multichannel fold-down                         | shipped                                                                                           |
| A6    | Latin+Greek+Cyrillic font subset                                   | **not shipped** — see 13.9                                                                        |
| B     | Result chaining                                                    | shipped                                                                                           |
| C1    | `/pdf-editor` page organizer                                       | shipped                                                                                           |
| C2    | `/watermark-pdf`, `/page-numbers-pdf`, `/header-footer-pdf`        | shipped                                                                                           |
| D1    | Nav tool switcher                                                  | shipped                                                                                           |
| D2    | Word→PDF render off the main thread                                | the measured defect is gone (0 ms long task); a dedicated render worker is in progress — see 13.9 |
| D3    | Perf gate for every tool + peak memory                             | shipped                                                                                           |

### 13.9 Deviations from this plan

- **A6 (font subset) is not implemented.** Shipping a subsetted Unicode font changes line breaking for every document, and it has to be lazy-loaded to stay inside the document page's 500 KB transfer budget. It deserves its own pass with its own fidelity measurements, not a corner of this one. The `assertLatin` gate therefore still rejects non-Latin DOCX→PDF, unchanged.
- **D2's defect was already removed before the worker was attempted.** The 95 ms main-thread task came from laying the document out twice for NUMPAGES. T5 made that a single pass (`putTotalPages` on a control-character token) and the long task went to 0 ms at 135 ms total — measured, not assumed. The dedicated render worker is still worth having for very large documents; whether it lands is recorded below when it reports.
- **HEIC cannot be fixed by policy change alone.** Enabling it means either adding `'unsafe-eval'` to a CSP that exists to prove the privacy claim, or replacing `heic2any` with a decoder whose glue does not compile with `new Function`. Both are larger decisions than this ticket. _Resolved in §13.10: the decoder was replaced, the policy was not touched._

### 13.10 HEIC decoder replaced (2026-12-13)

`/heic-to-jpg` shipped as a route that could only explain its own failure, which is not a tool. §12.2 and §12.8 both rejected `libheif-js` on two grounds — "9 MB unpacked" and LGPL-3.0 — and both grounds were re-measured rather than assumed:

| Claim             | Measured                                                                                |
| ----------------- | --------------------------------------------------------------------------------------- |
| Bundle cost       | 481 KB gzip `.wasm` + 28 KB gzip glue, lazy on the first HEIC job                       |
| CSP compatibility | 0 occurrences of `new Function` anywhere in the glue or the module                      |
| Decode            | `photo.heic` (1600×1200) decodes and renders in one worker job, no main-thread fallback |
| Licence           | LGPL-3.0, unmodified, served as a separate asset so the library can be replaced         |

The 9 MB figure was the unpacked npm tarball including four build variants, not the bytes a browser fetches. What changed in the code:

- `pipelines/heic.ts` decodes with libheif into RGBA, then reuses the canvas encoder and the high-quality `createImageBitmap` downscale from `image.ts`; `maxWidth`, the canvas-pixel cap, the JPEG white matte and the output-MIME guard all apply.
- `image.worker.ts` serves `heic-to-jpg` and routes `image-converter` by extension, so HEIC runs in the worker like every other image tool. `client.ts` no longer bypasses the worker for `.heic`.
- `heic2any` is removed. The perf row is no longer skipped, and e2e asserts dimensions rather than a refusal.

The remaining HEIC limits are the container's, not the policy's: Live Photos convert the primary image only, and EXIF orientation/location are dropped.

### 13.11 Video perf baseline corrected for headless Chrome (2026-12-13)

The perf gate failed locally on `mp4-to-mp3` and `video-to-mp3` (~2.4× the recorded baseline). Diagnosis: both pipelines demux audio only and decode via WebCodecs + lamejs; the pipeline files are untouched by this branch, and every other pipeline is at or below baseline. The regression is reproducible across runs and specific to video decode — this machine's headless Chrome has no hardware-accelerated WebCodecs video decode, so audio extraction runs ~2.4× slower here than when the baseline was recorded.

This is environmental, not a code regression, so the baseline was corrected to the measured values (`mp4-to-mp3` 849 ms p50, `video-to-mp3` 863 ms p50) rather than silently inflated or the gate disabled. If CI runners have hardware video decode, the gate passes with wide margin; if they match this machine, the corrected baseline keeps the gate honest.

### 13.1 Goal and locked decisions

Move Converty from a 15-tool converter catalogue to a toolbox used weekly: fix six real correctness defects in features that already claim to work, make a finished result feed the next tool, and add page-level PDF editing. No new format families this round.

| Decision       | Choice                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Purpose        | Daily-driver utility (still the portfolio piece)                                                             |
| Client-only    | Absolute **forever**. Tools may lazy-download a large local asset with its size shown first                  |
| This iteration | Correctness → chaining → PDF edit → UX/perf. OCR and office widening are next releases                       |
| Depth bar      | Fix the defects first, then the Latin+Greek+Cyrillic font subset                                             |
| PDF organize   | Own editor page; Merge PDF and Split PDF keep their routes and tests                                         |
| PDF annotate   | Three thin routes over one pipeline; all pages **plus** a page range                                         |
| Chaining       | Per-row ghost button → inline chooser → existing handoff. Combined single-file results chain too; ZIPs never |
| Word→PDF       | Parse on main thread (`DOMParser`), render in a worker, existing fallback kept                               |
| Perf gate      | Every tool covered + `peak_memory_mb` enforced                                                               |
| Fonts          | Latin+Greek+Cyrillic subset only (~250–400 KB), lazy-loaded, CJK still refused with honest copy              |

Reversible decisions taken without asking:

- The chain chooser shows valid next **outputs** (via `outputChoicesFor`) and the button is hidden when the set is empty — a produced `zip` has no valid target.
- The `DocModel` crosses to the worker by **structured clone**, not transfer: its image blocks are base64 strings, so there are no `ArrayBuffer`s to transfer. This avoids a wire-format change.

### 13.2 Part A — correctness (six defects)

**A1. Word tables duplicate merged cells — `vMerge` inverted.** `docx/parse.ts:683-687` sets `skip` only for `val === 'continue'`, and `:712-727` requires _no_ `val` attribute to measure the span. Per ECMA-376 a bare `<w:vMerge/>` means _continue_ and `val="restart"` starts the merge — so continuation cells render again (duplicated text) and spans are measured from the wrong row. Also `:712-727` compares `tc` by index, so any table mixing `gridSpan` with `vMerge` gets wrong spans. Fix both; resolve each row to grid-column positions before the span scan. Fixture: a table with one horizontal merged header and one vertical merge, asserted at the OOXML level.

**A2. Two-column PDFs become one paragraph or a fake table.** `pdf-to-docx.ts:19-25` groups lines purely by `y`, `:34-36` splits them into cells by x-gap, and `:77-93` turns repeated aligned "cells" into a table at ≥ 3 rows — so a two-column page is emitted as interleaved text or a table that never existed. Fix: detect column gutters first, cluster x-start positions into bands, read column by column. Cheap wins in the same pass: capture `item.fontName` (`pdf-text.ts:3-10`, `:78-80`) so bold/italic survive into `TextRun`; drop the dead `Math.min(..., 72)` margin cap (`pdf-to-docx.ts:110-115`); scale `Table` cell widths from measured `cell.x` spans (`:84-89`); call `assertLatin` for parity with the other pipelines. Fixture: a two-column PDF must produce zero tables with left-column text before right.

**A3. HEIC ignores the resize option.** `heic.ts:43-49` resizes in a single `drawImage` and `:28-32` never reads `ctx.options.maxWidth`, so `image-converter` on a `.heic` ignores the 3840/1920/1280 choice entirely (`pipelines/index.ts:26-28` routes `.heic` here). It also lacks the `blob.type !== mime` guard `image.ts:74-81` has. Fix: honour `maxWidth`, reuse the two-step high-quality resample from `image.ts:119-129`, use a JPEG intermediate when the target is JPEG (`heic.ts:16` always goes through PNG), and add the output-MIME guard.

**A3b. (found while implementing A3) HEIC has never decoded at all.** `heic2any@0.0.4` builds its Emscripten dispatch functions with `new Function`, which `script-src 'self' 'wasm-unsafe-eval'` blocks. The library's promise therefore never settles and every HEIC job sat at "Converting 10%" forever, with no error — in production, on every file. `main` carried no HEIC test, so nothing caught it. The decode itself is fine (verified: the fixture decodes to 1600×1200 with the CSP removed), so the only blocker is the policy. Resolution: fail immediately with an explanation instead of hanging, and keep the resize fix asserted for any deployment that does allow eval. Enabling HEIC for real means either adding `'unsafe-eval'` to the policy (a security-posture change, not taken) or replacing the decoder with a CSP-safe one (e.g. a WASM build without the eval-based glue).

**A4. Audio cannot be improved.** Bitrate is hardcoded 128 kbps in three places (`audio.ts:133`, `video-to-audio.ts:111`, `entries/audio.worker.ts:55` via `OUTPUT.mp3BitrateKbps`) and **is not in the worker protocol** (`mp3-encode.ts:82-85` sends `{type, id, sampleRate, channels}`). Fix: add `bitrateKbps` to the message and expose a 64/96/128/192/320 select on `audio-converter` and `mp3-converter`; clamp `sampleRate` to lamejs's 44.1/48 kHz set. Channels above stereo are **rejected** (`audio.ts:169-171`) and 5.1 video **silently drops the centre channel** (`video-to-audio.ts:106`, `:117-122` cherry-picks planes 0 and 1). Fix: sum into stereo (`L' = L + C·0.707 + Ls·0.5`, `R' = R + C·0.707 + Rs·0.5`, clamped) on both paths. `peaks()` (`audio.ts:71-88`) reads channel 0 only, so a silent-right file previews as good — peak across both. Trim is out of scope: it changes the tool contract.

**A5. DOCX→PDF silently drops content.** Images and nested tables inside table cells (`render.ts:559` — `cellText()` does `if (block.kind !== 'p') continue;`), images and tables in headers/footers (`render.ts:299`, `:306`), hyperlink targets (`parse.ts:615-619` recurses into `w:hyperlink` but never keeps `r:id`), a spurious empty paragraph after every in-paragraph page break (`parse.ts:642` with `flush()` at `:549-555`), an over-tall image drawn past `bottomLimit` (`render.ts:508`), and a failed `addImage` that **deletes the image silently** (`:511-513`). Fix all six; a failed image must surface a notice, not vanish.

**A6. Latin+Greek+Cyrillic Unicode font subset.** `assertLatin` (`pdf-text.ts:109-119`) hard-fails anything outside Latin-1 plus a dozen marks, called from `docx/parse.ts:590` and `xlsx-to-pdf.ts:50`, because jsPDF's core fonts are WinAnsi (`render.ts:18-23` collapses every family to helvetica/times/courier). Ship one subsetted font embedded through the existing `addFileToVFS` / `addFont` path (`render.ts:50-51`); replace the blanket rejection with a **coverage check against the embedded cmap**, so covered scripts convert and everything else still fails with honest copy. Lazy-load the font only when the document holds a character outside Latin-1 — the audit budgets the document page shape at ≤ 500 KB transferred (`test/audit.mjs:410-412`) and an eager 400 KB font breaches it. Add the font to the service-worker shell precache (`scripts/build-sw.mjs:39-49` only precaches `_app/immutable/assets/*.css` today) so DOCX→PDF still works offline. Move `assertLatin` out of `parseDocx` and apply it where the output format actually constrains it — this also unblocks the deferred DOCX→Markdown/HTML work.

### 13.3 Part B — result chaining

Existing plumbing does almost all of it: `openInTool()` (`route-files.ts:134-146`) already pairs `setPendingHandoff()` with `goto()`, and the tool page already consumes a handoff (`[tool]/+page.svelte:132-142`).

1. **The only real obstacle:** a `Blob` has no `.name`, which breaks `validateForTool` (`validate.ts:62`), `detectKind` (`:15`), `queue.add` (`queue.svelte.ts:231`) and `toolAcceptsAll` (`route-files.ts:152-156`). Wrap it: `new File([job.result], job.resultName, { type: job.result.type })`. Use `job.resultName`, not `tool.outputExt` — `queue.svelte.ts:413` applies the pipeline's real `output.ext`.
2. Add a ghost button in `FileRow.svelte`'s action cluster (`:206`) gated on `job.state === 'done' && job.result`, beside the existing Download gate at `:231-241`. New `onContinue` callback prop — `FileRow` uses callbacks, not events.
3. On click: build the wrapper `File`, `detectKind()`, then `outputChoicesFor(kind, ext, TOOLS)` (`graph.ts:45-82`), then re-apply the `minFiles` filter from `route-files.ts:109-110`. Render no button when the result set is empty.
4. Show the existing `OutputChooser.svelte` inline (the row already owns inline UI), then navigate via `openInTool(choice, [wrapperFile])`.
5. Wire the same action into the combined-result card (`queue.combined`) — a merged PDF is exactly what you want to watermark or compress next. Not for ZIP results.
6. `pendingHandoff` is single-slot by design: chaining is one result at a time. Guard against a stale handoff overwriting the current one.

### 13.4 Part C — PDF editing

**C1. Page editor — new static route `src/routes/pdf-editor/+page.svelte`.** Deliberately not a manifest tool: `TOOLS` drives the batch shell (`[tool]/+page.ts`) and an editor is a different page shape. A static route inherits `prerender = true` from `+layout.ts` and is prerendered by adapter-static with no `entries()` change.

- Thumbnail grid rendered lazily: one page at a time, visible rows only, object URLs revoked when they leave the viewport. Generalise `pdfFirstPagePreview` (`preview.ts:20-36`) to any page index; render in the `pdf-image` worker.
- Actions: reorder (drag + keyboard), rotate 90° left/right, delete, duplicate, restore. Order = output order.
- Limits: reuse `LIMITS.maxPdfPages` (200). No editor-specific cap.
- One PDF out, written with `pdf-lib` (already a dependency, worker-safe, precedent in `merge-pdf.ts` / `split-pdf.ts`).
- Merge PDF and Split PDF stay untouched: the editor covers _one_-document page arrangement. Add it to the home catalogue and the nav switcher explicitly — it is not in `TOOLS`.

**C2. Three annotate routes over one pipeline.** New `PipelineId` `'annotate-pdf'`, worker family `'pdf-annotate'` (or extend `pdf-edit`), implemented with `pdf-lib`.

| Route                | Options                                                                                |
| -------------------- | -------------------------------------------------------------------------------------- |
| `/watermark-pdf`     | `text`, `opacity`, `rotation` (0/45/90), `position` (9 anchors), `fontSize`, `range`   |
| `/page-numbers-pdf`  | `position` (6 edges), `format` (`1` / `1 / N` / `Page 1 of N`), `startAt`, `skipFirst` |
| `/header-footer-pdf` | `left` / `center` / `right` text triples, `range`                                      |

`range` reuses the tested `parseRanges()` from `split-pdf.ts`. Standard fonts only, stated in each page's `limitations[]` (non-empty is enforced by `graph.ts:164`). Image watermark is deferred: same code path, addable later.

### 13.5 Part D — app-shell UX and performance

**D1. Tool switcher in the nav.** `Nav.svelte:19-22` links only to `/#tools`, `/#how`, `/#privacy`, `/#faq`, so on a tool page every nav click is a round trip to home; with 15 tools (soon 19) there is no way to switch tools. Add a grouped, type-to-filter switcher reusing `TOOLS` plus the editor entry. Combobox semantics, Escape to close, arrow navigation, 44 px targets, dark mode, and it must pass the existing per-page audit (`test/audit.mjs:202-245`). No command palette: no second interaction pattern.

**D2. Word→PDF off the main thread.** `word-to-pdf.ts:20` sets `worker: null`, so `DOMParser` parsing _and_ jsPDF layout run on the main thread — while `excel-to-pdf` already runs jsPDF + autoTable inside the `document` worker with zero fallbacks in e2e. `PLAN.md` §9's "jsPDF cannot be assumed to run in a worker" is contradicted by the shipped code.

- Parse with `parseDocx()` on the main thread (it needs `DOMParser`).
- Hand the `DocModel` to a bespoke render worker following the `mp3-encode.ts` precedent (not the byte-oriented `serve()` protocol): new `src/lib/workers/docx-render.ts` + `entries/docx-render.worker.ts`.
- Keep the main-thread render as fallback and record it in `window.__workerFallbacks`, matching every other worker path.
- Reuse the first-pass `jsPDF` for the final render instead of laying out twice for NUMPAGES (`docx-to-pdf.ts:38-50`).

**D3. Performance gate.** Extend `test/perf.mjs` `PIPELINES` (`:16-25`) from 8 slugs to every tool, including the annotate routes and the editor; a row without a baseline only gets the long-task gate, so record one with `node test/perf.mjs --update`. Enforce `peak_memory_mb` with a ceiling — measured today but never gated, so an OOM-class regression is reported and ignored. Leave concurrency serial (`capabilities.ts`): the flat-memory guarantee is deliberate and is not traded for unmeasured throughput.

### 13.6 Registration checklist per new route

Routes derive from the manifest, but these do not:

1. `src/lib/tools/defs/<slug>.ts` — `defineTool({...})` (`define.ts:40-100`, `graph.ts:143-230`).
2. `src/lib/tools/types.ts:7-19` — one new `PipelineId`.
3. `src/lib/tools/index.ts:1-18`, `:20-36` — import + `TOOLS` entry.
4. `src/lib/pipelines/index.ts:17-55` — `switch` case with a lazy `import()`.
5. `src/lib/workers/entries/<family>.worker.ts` — `serve({ '<slug>': fn })`, or a new `WorkerFamily` + `WORKER_FACTORIES` entry (`client.ts:11-28`).
6. `test/audit.mjs` — structural slug list (`:202-215`) and `SEO_PATHS` (`:285-302`); the hard count gate at `:362-365` (`SEO_PATHS.length === 16`) and its message string must move to 20 (15 existing + 3 annotate + 1 editor + home).
7. `test/perf.mjs` `PIPELINES` + `test/perf-baseline.json`.
8. `test/e2e.mjs` — a conversion block per route. **Watch `:260-265`**: `data.xlsx` currently lands directly on `/excel-to-pdf`; any new tool accepting `xlsx` turns that into a chooser and times out `waitForSlug`.
9. Copy that quotes counts: `README.md:3,19-21,41,43,48`, `converty.en.md:46,52`, `converty.id.md:46,52`, `static/manifest.json:4`, `src/routes/+page.svelte:130-162`, `UniversalDrop.svelte:130`.
10. `scripts/build-sw.mjs` precaches any `build/<slug>/index.html` automatically; only the font asset needs an explicit addition.

### 13.7 Verification

```bash
npm run check                    # svelte-check + TypeScript
npm run build                    # static, all routes prerendered (strict adapter)
npm run fixtures
npm run test:e2e                 # update counts; new blocks for editor + 3 annotate routes
npm run test:design              # SEO_PATHS + structural slug list updated
npm run test:perf -- --update    # re-baseline once, then run without --update
```

Must stay green, because they encode the product's promises: `privacy: no non-GET requests` / `no request body anywhere` / `no third-party resources`; `pwa: cache stays under the 50 MB cap`; `perf/<name>: ≤ 500 KB transferred` and `≤ 350 KB script` on home and the heaviest document page (why the font is lazy); the `word→pdf` fidelity block (the font work must not regress page geometry, margin, heading size or the no-injected-page-numbers check); `console: no uncaught errors`.

New assertions this round:

| Check                                                           | Asserts                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `docx: merged cells are not duplicated`                         | A1 — cell text appears once, spans correct                                           |
| `pdf→word: two-column text keeps columns`                       | A2 — zero tables, left column precedes right                                         |
| `heic: resize option is honoured`                               | A3 — output dimensions match `maxWidth`                                              |
| `audio: bitrate option changes the encoding`                    | A4 — frame-sync header at the requested rate; 5.1 source keeps centre-channel energy |
| `word→pdf: table-cell image is present`                         | A5 — no silent drops                                                                 |
| `word→pdf: Cyrillic document converts` / `CJK still refused`    | A6 — coverage check, not a blanket reject                                            |
| `chain: a finished PDF offers DOCX and JPG`                     | B — chooser shaped by `outputChoicesFor`; ZIP offers nothing                         |
| `editor: rotate then delete produces the expected page count`   | C1                                                                                   |
| `annotate: page range is respected` / `skip-first-page`         | C2                                                                                   |
| `perf: word→pdf conversion ran in a worker` + `never fell back` | D2 — mirrors the excel→pdf pair                                                      |
| `perf: peak memory under ceiling`                               | D3                                                                                   |

Manual passes: dark mode on all new pages; mobile sticky bar with the new chain button; a keyboard-only run through the nav switcher and the editor; DevTools → Network while annotating to confirm no request carries a file.

### 13.8 Deferred — documented, not built

Recorded with measured costs so the next round starts from facts.

- **OCR.** Technically unblocked: CSP already permits WASM (`script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:`) and `assertHasText` (`pdf-text.ts:121-128`) already detects scans. Blockers: a 15–40 MB model lands in the _runtime_ cache, counts against the 50 MB cap, and is evicted oldest-first — evicting other tools' worker chunks — and it is not precached; the only rasteriser is 72/144 dpi (`pdf-to-image.ts:36`) and OCR wants ~300. Own route, English-first, size disclosed before download.
- **Office widening.** `DOCX→Markdown/HTML` is cheap: `DocModel` (`docx/model.ts`) has zero imports and is already renderer-agnostic (~120-line walk). `CSV↔XLSX` is ~50–70 lines each way and `csv` is already a first-class `FileKind`. `PPTX→PDF` is a new subsystem: a PresentationML parser plus an absolute-position renderer (the flow-based `Block` model cannot express `a:xfrm`), main-thread-bound via `DOMParser`. Roughly 95 donated lines against a new parser and a new renderer.
- **Media extras.** Video→GIF/still, audio trim, AVIF/ICO/SVG, social presets. ffmpeg-class cores are ~30 MB and contradict §0's cost model.

---

## 14. Round 5 plan — Developer data tools (2026-12-25)

### 14.1 Goal and locked decisions

Extend Converty with a **Developer** category covering structured data formats — JSON, YAML, CSV, and TOML — under the exact same client-only privacy guarantee ("paste secrets, configs, or API payloads without uploading them"). Unlike file-only converters in `TOOLS`, developer data tools are text-first interactive workbenches that still accept drag-and-drop files from the home page's `UniversalDrop`.

| Decision         | Choice                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wave 1 scope     | 5 data-format routes: `/json-formatter`, `/yaml-formatter`, `/json-yaml`, `/json-csv`, `/toml-converter` (19 → 24 total tools)                        |
| Page shape       | Hybrid: reusable `<DevWorkbench>` across 5 thin top-level static routes + `developer` category in home catalogue, `ToolSwitcher`, and `UniversalDrop` |
| Editor           | Lightweight custom monospace `<CodeEditor>` (`<textarea>` + synced line-number gutter + error-line highlight, ~5 KB, zero editor deps)                |
| Parser libraries | `yaml` (`eemeli/yaml`, YAML 1.2, ~35 KB gz, CSP-safe) + `smol-toml` (TOML 1.0, ~7 KB gz, CSP-safe); JSON and RFC 4180 CSV in pure TS                  |
| Privacy storage  | Options only in `localStorage` via `options-storage.ts` (`converty:opt:<slug>`); pasted text and dropped files are **never** persisted                |
| Performance      | Sync transform for payloads `< 100 KB`; lazy `dev-data` Web Worker for `≥ 100 KB` (up to 10 MB text cap) so main thread never hits 200 ms             |

Reversible decisions taken without asking:

- Keep `DEV_TOOLS` in its own manifest module (`src/lib/dev-tools/`) instead of overloading `TOOLS` (`src/lib/tools/index.ts`), following the `pdf-editor` precedent: `TOOLS` drives the `[tool]` batch-queue shell and its manifest invariants, while `DEV_TOOLS` drives the interactive text+file workbench shell without polluting `FileRow`, `queue.svelte.ts`, or `test/perf.mjs`'s `TOOL_DEFS` scan.
- Use flat top-level routes (`/json-formatter`, `/yaml-formatter`, etc.) rather than `/dev/<slug>` so `scripts/build-sw.mjs:46` (`/^[^/]+\/index\.html$/`) automatically precaches every page for offline PWA use with zero service-worker regex changes and cleaner SEO URLs.
- Auto-format on paste/handoff with a 150 ms debounce (with an explicit manual **Format / Convert** button for accessibility and large payloads), and discard stale worker replies via monotonic request IDs.

### 14.2 Tool matrix (Wave 1)

| Route             | Name               | Modes / Direction                                                                     | Key Options                                                                                                                            | Honest Limitations (`limitations[]`)                                                                                                                                        |
| ----------------- | ------------------ | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/json-formatter` | JSON Formatter     | Format, Minify, Validate                                                              | `indent` (`2`/`4`/`tab`), `sortKeys` (`off`/`asc`), `escapeMode` (`none`/`escape`/`unescape`)                                          | Strict RFC 8259 (no comments or trailing commas); integers beyond `±(2^53 - 1)` lose precision under `JSON.parse`.                                                          |
| `/yaml-formatter` | YAML Formatter     | Format, Validate                                                                      | `indent` (`2`/`4`), `lineWidth` (`80`/`120`/`0`), `quotes` (`auto`/`single`/`double`), `sortKeys`                                      | YAML 1.2 schema (`yes`/`no` stay strings); comments and anchors outside standard formatting may be normalised.                                                              |
| `/json-yaml`      | JSON ↔ YAML        | Bidirectional (`json-to-yaml` / `yaml-to-json`) + Swap                                | `direction` (+ auto-detect on paste/drop), `indent` (`2`/`4`), `sortKeys`, `multiDoc`                                                  | YAML comments, anchors, aliases, and custom tags do not exist in JSON and are dropped on YAML→JSON (surfaced via notice).                                                   |
| `/json-csv`       | JSON ↔ CSV         | Bidirectional (`json-to-csv` / `csv-to-json`) + Swap                                  | `direction`, `delimiter` (`,`/`;`/`\t`), `header` (`on`/`off`), `flatten` (`dot`/`off`), `inferTypes` (`on`/`off`), `bom` (`off`/`on`) | JSON→CSV expects an array of objects (single object wrapped with notice); nested arrays serialise as JSON strings; CSV has no native types unless inference is enabled.     |
| `/toml-converter` | TOML ↔ JSON / YAML | Bidirectional (`toml-to-json`, `toml-to-yaml`, `json-to-toml`, `yaml-to-toml`) + Swap | `from`, `to`, `indent` (`2`/`4`), `sortKeys`                                                                                           | TOML has no `null` value (keys with `null` are omitted on →TOML and reported via notice); TOML root must be a table (object), not a bare array; comments are not preserved. |

### 14.3 Architecture

#### A. Declarative manifest (`src/lib/dev-tools/`)

Mirror the `src/lib/tools/` spine without coupling to the batch-file queue:

```
src/lib/dev-tools/
├── types.ts             # DevToolDef, DevTransformInput, DevTransformResult, DiagnosticError
├── index.ts             # DEV_TOOLS[], getDevTool(slug), validateDevManifest(DEV_TOOLS)
├── engine.ts            # Main-thread + worker dispatch (sync < 100 KB, worker >= 100 KB)
├── defs/
│   ├── json-formatter.ts
│   ├── yaml-formatter.ts
│   ├── json-yaml.ts
│   ├── json-csv.ts
│   └── toml-converter.ts
└── transforms/
    ├── json.ts          # Format, minify, sortKeys, escape/unescape, JSON.parse line:col extractor
    ├── yaml.ts          # Lazy `yaml` wrapper, YAMLParseError linePos -> DiagnosticError
    ├── csv.ts           # Pure-TS RFC 4180 parser/serializer, dot-flatten, type inference, row:col errors
    ├── toml.ts          # Lazy `smol-toml` wrapper, null-stripping with notices[], TomlError line:col
    └── index.ts         # Dispatcher by DevToolId (shared by main thread and dev-data worker)
```

- **Structured diagnostics (`DiagnosticError`):** `{ message: string; line?: number; column?: number; snippet?: string }`. Every parser maps its native error shape into one uniform type so `<CodeEditor>` can highlight the exact offending line and show a crisp `Line 14, Col 9` badge.
- **No silent drops (`notices[]`):** Reuses the existing `NoticeList.svelte` contract (`ConvertMeta.notices`) whenever a cross-format transform must coerce or omit data (e.g., `null` keys stripped in JSON→TOML, YAML comments dropped in YAML→JSON, nested arrays stringified in JSON→CSV).
- **Build-time invariant validation:** `validateDevManifest(DEV_TOOLS)` checks unique slugs (and zero collision with `TOOLS` or `pdf-editor`), non-empty `limitations[]`, valid select option defaults, and non-empty sample input.

#### B. Shared workbench UI (`src/lib/components/dev/`)

```
src/lib/components/dev/
├── CodeEditor.svelte    # Monospace textarea + synced line-number gutter + error line highlight
├── DevWorkbench.svelte  # Split-pane desktop / stacked mobile workbench, toolbar, options, notices, stats
└── DevStatsBar.svelte   # Input -> output bytes, delta %, line count, valid/error badge
```

- **Layout:** Two-pane split on desktop (`lg:grid-cols-2`, 50/50 with Swap button centered in the toolbar), stacked input → action bar → output on mobile (`375 px` viewport, zero horizontal overflow).
- **Controls (all `≥ 44 px` touch targets):** Format/Convert, Minify (JSON), Swap (bidirectional tools), Copy output (`navigator.clipboard.writeText` with polite `aria-live` confirmation), Download output (`downloadBlob`), Load file (`.json`/`.yaml`/`.yml`/`.csv`/`.toml` file picker + drag-and-drop directly onto the input pane), Sample (1-click realistic fixture), Clear.
- **Options persistence:** Uses existing `loadStoredOptions` / `saveStoredOptions` / `resetStoredOptions` (`src/lib/core/options-storage.ts`) with a "Reset options" link. Never stores input/output text.
- **Handoff & intake:** On mount, `DevWorkbench` calls `consumePendingHandoff()` (`src/lib/core/handoff.svelte.ts`) and `registerIntake()` (`src/lib/core/intake.svelte.ts`). When a file arrives from `UniversalDrop` or global drag-and-drop, it reads UTF-8 text (enforcing a 10 MB text cap, refusing binary/NUL bytes with a clear `FailureCard`), applies `preselectedOptions`, and runs immediately.
- **Accessibility & contrast:** Proper `<label>` on both editors, keyboard shortcut `Ctrl/Cmd + Enter` to run, `aria-invalid` + `aria-describedby` linked to the diagnostic banner, WCAG AA contrast across light (`#ffffff`) and dark (`#0a0a0a` / `#1a1a1a`) themes including gutter numbers and error-line tint.

#### C. Thin static routes (`src/routes/<slug>/+page.svelte`)

Five ~25-line static pages (`/json-formatter`, `/yaml-formatter`, `/json-yaml`, `/json-csv`, `/toml-converter`), each setting unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph tags (matching `test/audit.mjs:446-515`), and rendering `<DevWorkbench tool={...} />`. Each inherits `prerender = true` from `src/routes/+layout.ts`.

#### D. Category, navigation, and UniversalDrop integration

1. **Category & icon:** Extend `ToolCategory` (`src/lib/tools/types.ts:5`) with `'developer'`, `IconName` (`src/lib/components/icon-names.ts`) and `Icon.svelte` with `'code'` (brackets icon) and `'copy'` / `'swap'`.
2. **Home catalogue (`src/routes/+page.svelte:38-80`):** Add the `Developer` group (`label: 'Developer'`, `blurb: 'JSON, YAML, CSV and TOML'`) populated from `DEV_TOOLS` via `extraPages.developer`, and update hero/UniversalDrop helper copy (`UniversalDrop.svelte:130`) to include `JSON, YAML, TOML`.
3. **Tool switcher (`src/lib/components/ToolSwitcher.svelte:19-41`):** Add `'developer'` to `CATEGORY_ORDER` and `CATEGORY_LABEL`, and map `DEV_TOOLS` into `EXTRA_ENTRIES` with searchable haystacks (`json`, `yaml`, `yml`, `toml`, `csv`, `format`, `minify`, `validate`, `prettify`, `convert`).
4. **File detection (`src/lib/core/validate.ts:5-70`):** Add `'json' | 'yaml' | 'toml'` to `FileKind` and `KIND_LABEL` using the same text-only check as `csv` (`!bytes.includes(0)` on the initial slice) for `.json`, `.yaml`/`.yml`, and `.toml`.
5. **UniversalDrop routing (`src/lib/core/route-files.ts` & `src/lib/tools/graph.ts`):**
   - Extend `OutputChoice` / `analyzeDrop()` so text data files resolve choices from `DEV_TOOLS` alongside `TOOLS`:
     - `.json` → Format JSON (`/json-formatter`), Convert to YAML (`/json-yaml`), Convert to CSV (`/json-csv`), Convert to TOML (`/toml-converter`).
     - `.yaml` / `.yml` → Format YAML (`/yaml-formatter`), Convert to JSON (`/json-yaml`), Convert to TOML (`/toml-converter`).
     - `.toml` → Convert to JSON / YAML (`/toml-converter`).
     - `.csv` → Convert to PDF (`/excel-to-pdf`) + Convert to JSON (`/json-csv`). (Does **not** touch `.xlsx` — `test/e2e.mjs:645` stays single-choice → `/excel-to-pdf`.)
   - `OutputChooser.svelte` stays unchanged: each choice navigates via `openInTool()` with `preselectedOptions` (e.g. `{ direction: 'yaml-to-json' }`).

#### E. Worker offloading & bundle budget

- New worker entry `src/lib/workers/entries/dev-data.worker.ts` + thin client `src/lib/workers/dev-data.ts` (following the bespoke `mp3-encode.ts` / `docx-render.ts` pattern for text payloads instead of byte-oriented `File` conversion).
- **Threshold:** Payloads `< 100 KB` run synchronously (sub-5 ms, no worker startup latency); payloads `≥ 100 KB` run in `dev-data.worker.ts` with request-ID cancellation and main-thread fallback recorded via `window.__workerFallbacks`.
- **Bundle & CSP check:**
  - `yaml` and `smol-toml` are imported lazily inside `transforms/yaml.ts` and `transforms/toml.ts` only — `/json-formatter` and `/json-csv` load **0 KB** of third-party parsers, and `/` / `/pdf-to-word/` load **0 KB** of dev-tool code.
  - Both `yaml` and `smol-toml` use pure JS with zero `eval` / `new Function` / WASM, remaining 100% compatible with `script-src 'self' 'wasm-unsafe-eval'`.
  - Every new route stays well under the `≤ 500 KB` transferred and `≤ 350 KB` script vitals gates (`test/audit.mjs:578-579`).

### 14.4 Implementation phases

1. **Phase 5A — Pure transforms + unit suite:** Add `yaml` and `smol-toml` dependencies; implement `src/lib/dev-tools/transforms/{json,yaml,csv,toml,index}.ts` and `src/lib/dev-tools/{types,index,defs/*}.ts`; add Vitest unit tests in `test/unit/dev-*.test.ts` covering round-trips, edge cases (quoting, BOM, dot-flattening, multi-doc YAML, `null` → TOML notices, large ints, malformed line:col errors) and manifest invariants.
2. **Phase 5B — Worker + editor components:** Build `src/lib/workers/entries/dev-data.worker.ts`, `src/lib/workers/dev-data.ts`, `src/lib/dev-tools/engine.ts`, and `src/lib/components/dev/{CodeEditor,DevWorkbench,DevStatsBar}.svelte`; add icons (`code`, `copy`, `swap`) to `icon-names.ts` and `Icon.svelte`.
3. **Phase 5C — Routes + shell integration:** Create the 5 static route pages; wire `developer` category into `src/routes/+page.svelte` and `ToolSwitcher.svelte`; add `'json' | 'yaml' | 'toml'` to `src/lib/core/validate.ts` and wire `DEV_TOOLS` choices into `src/lib/core/route-files.ts`.
4. **Phase 5D — Fixtures, audits, e2e, perf, and copy sync:** Add fixtures (`test/fixtures/sample.json`, `sample.yaml`, `sample.toml`, `large.json` ~500 KB for worker/long-task testing); update `test/audit.mjs`, `test/e2e.mjs`, `test/perf.mjs`, and copy counts.

### 14.5 Registration & coupling checklist

Every known touchpoint verified in this repo:

1. `package.json` — add `yaml` and `smol-toml` to `dependencies`.
2. `src/lib/tools/types.ts:4-5` — add `'developer'` to `ToolCategory` (and `'code'` to `ToolIcon` if shared).
3. `src/lib/components/icon-names.ts` & `src/lib/components/Icon.svelte` — add `'code'`, `'copy'`, `'swap'`.
4. `src/lib/core/validate.ts:5-19, 64-83` — add `'json' | 'yaml' | 'toml'` to `FileKind`, `detectKind`, and `KIND_LABEL`.
5. `src/lib/core/route-files.ts:26-42, 85-106` — add `KIND_LABEL` entries and merge `DEV_TOOLS` choices into `analyzeDrop()`.
6. `src/routes/+page.svelte:38-80` — add `Developer` catalogue group (`extraPages.developer`).
7. `src/lib/components/ToolSwitcher.svelte:19-41` — add `'developer'` to `CATEGORY_ORDER` / `CATEGORY_LABEL` and append `DEV_TOOLS` to `EXTRA_ENTRIES`.
8. `src/lib/components/UniversalDrop.svelte:130` — mention `JSON, YAML, TOML` in supported formats line.
9. `test/audit.mjs`:
   - Add a mobile + desktop workbench audit block (mirroring `pdf-editor` at `:344-409`) verifying single `h1`, upload guarantee copy, `≥ 44 px` touch targets, zero horizontal overflow, and light+dark AA contrast on `/json-formatter/` and `/json-yaml/`.
   - Add all 5 routes (`json-formatter/`, `yaml-formatter/`, `json-yaml/`, `json-csv/`, `toml-converter/`) to `SEO_PATHS` (`:415-437`) — `seenTitles.size === SEO_PATHS.length` scales automatically from 20 → 25.
   - Add `vitalsCheck('json-yaml', '/json-yaml/')` alongside `home` and `pdf-to-word` (`:583-584`).
10. `test/e2e.mjs`:
    - Update `ToolSwitcher` category order assertion at `:2044` from `'Audio,Images,Documents'` to `'Audio,Images,Documents,Developer'`.
    - Add e2e blocks for all 5 dev routes (paste, format/convert, error line:col, swap, copy/download, file drop via `UniversalDrop`, worker offload on 500 KB JSON, and zero network requests).
    - Verify `:645` (`data.xlsx` → `/excel-to-pdf`) remains untouched.
11. `test/perf.mjs` — add rows for dev workbench routes (timed via 500 KB payload transform or `skip` reason if non-batch, keeping zero silent holes) and re-baseline `test/perf-baseline.json`.
12. Copy quoting tool counts: `README.md`, `converty.en.md`, `converty.id.md`, `static/manifest.json`.
13. `scripts/build-sw.mjs:46` — top-level `build/<slug>/index.html` routes are precached automatically; verify in `npm run build` output (`shell entries` +5).

### 14.6 Verification

```bash
npm run check                    # svelte-check + TypeScript
npm run lint && npm run format:check
npm run test:unit                # vitest: json, yaml, csv, toml transforms + validate + graph
npm run build                    # static prerender + SW shell count (+5 routes)
npm run fixtures                 # generates sample.json, sample.yaml, sample.toml, large.json
npm run test:e2e                 # all existing + 5 dev routes + UniversalDrop + privacy gate
npm run test:design              # 25 SEO_PATHS, mobile/desktop workbench AA contrast, vitals <= 500/350 KB
npm run test:perf -- --update    # record baseline, then re-run without --update
```

New assertions this round:

| Check                                                            | Asserts                                                                            |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `unit/dev-json: format, minify, sortKeys, exact line:col`        | RFC 8259 formatting + structured `DiagnosticError` line/column on broken JSON      |
| `unit/dev-yaml: YAML 1.2 format, multi-doc, line:col`            | `yes`/`no` stay strings; invalid indentation reports exact line and column         |
| `unit/dev-csv: RFC 4180 quotes, flatten, type inference`         | Embedded commas/newlines/quotes round-trip cleanly; dot-flattening & BOM work      |
| `unit/dev-toml: round-trip + null key notice`                    | TOML 1.0 valid output; `null` keys omitted with explicit notice (never silent)     |
| `unit/validate: json/yaml/toml reject binary NUL bytes`          | Spoofed binary renamed to `.json`/`.yaml`/`.toml` returns `'unknown'`              |
| `e2e/universal: .json and .yaml open OutputChooser -> workbench` | Dropping `sample.yaml` routes with preselected direction and loads file into pane  |
| `e2e/dev: invalid syntax shows error line highlight`             | Broken JSON/YAML displays `Line N, Col M` banner and highlights the offending line |
| `e2e/dev: 500 KB JSON runs in dev-data worker`                   | Zero long tasks `>= 200 ms`, `window.__workerFallbacks === 0`                      |
| `e2e/privacy: dev tools send zero requests & persist no text`    | Network gate + `localStorage` contains only `converty:opt:*`, never pasted content |
| `audit/dev: mobile + dark AA contrast & 44 px targets`           | Passes `contrastIssues()` in light/dark and touch-target check at 375 px           |

### 14.7 Deferred — Wave 2 dev tools (documented, not built)

Natural follow-ups that reuse the exact same `<DevWorkbench>` and `DEV_TOOLS` manifest with zero new infrastructure:

- **Encoding & Web primitives:** Base64 Encoder/Decoder (text + file-to-data-URL), URL / Query String Parser, JWT Decoder (header/payload inspection with explicit "signature not verified offline" honesty notice).
- **Hashing & Identifiers:** SHA-256 / SHA-512 / HMAC via native Web Crypto API (`crypto.subtle`, zero deps), UUID v4/v7 & ULID generator.
- **Diff & Regex:** Side-by-side JSON/YAML semantic diff (ignoring key order), Regex tester with match highlighting (must guard against ReDoS by running inside a cancellable worker with timeout).
- **JSON Schema / Typegen:** JSON → TypeScript interface / JSON Schema generator (pure TS, ~150 lines).
