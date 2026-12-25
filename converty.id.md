# Converty — Engine Konversi Berkas Sisi Klien

13 Des 2026[Lihat proyek](https://github.com/ridwanmuh3/converty)

Tiga puluh dua perkakas peramban (konverter berkas dan utilitas developer) yang berjalan 100% di dalam peramban: tanpa unggah ke server, tanpa akun, terisolasi dalam Web Worker, penegakan Content Security Policy yang ketat, dan dukungan PWA offline penuh.

**Tipe**
: Proyek

**Lini Waktu**
: Sep 2026 – Des 2026

**Teknologi**
: SvelteKit 3 · Svelte 5 · TypeScript · Tailwind CSS 4 · Web Workers · WebCodecs · pdf.js · pdf-lib

> Tiga puluh dua perkakas peramban (konverter berkas dan utilitas developer) yang berjalan 100% di dalam peramban: tanpa unggah ke server, tanpa akun, terisolasi dalam Web Worker, penegakan Content Security Policy yang ketat, dan dukungan PWA offline penuh.

|                |                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Tipe**       | Portofolio / showcase rekayasa perangkat lunak                                                                                       |
| **Peran**      | Solo — desain manifes, alur kerja web worker, penjadwalan memori, arsitektur PWA, perkakas pengujian                                 |
| **Teknologi**  | SvelteKit 3 · Svelte 5 (runes) · TypeScript · Tailwind CSS 4 · Web Workers · WebCodecs · `pdfjs-dist` · `pdf-lib` · `docx` · `jspdf` |
| **Status**     | PWA statis siap produksi; berfungsi offline penuh, tanpa ketergantungan server                                                       |
| **Repositori** | [`converty`](https://github.com/ridwanmuh3/converty)                                                                                 |

---

## 1. Gambaran Proyek

Layanan konversi berkas berbasis web umumnya membawa risiko tersembunyi: privasi yang terancam, batasan ukuran berkas, hingga pengunggahan dokumen rahasia ke server pihak ketiga. Tantangan rekayasa utama bukan sekadar merancang antarmuka masukan berkas — melainkan **menjalankan pemrosesan dokumen, gambar, dan media langsung di dalam engine peramban** dengan tetap menjaga responsivitas UI, melindungi memori perangkat pengguna, serta menjamin privasi _zero-trust_ yang terverifikasi.

Converty menghadirkan platform perkakas tanpa server: mengonversi PDF ke Word, mengekstrak audio dari video menggunakan WebCodecs, mengompresi gambar, menata ulang dan memberi anotasi pada halaman PDF, menggabung/memisah PDF, dan mengodekan MP3 — seluruhnya dieksekusi secara lokal di sisi klien melalui Web Workers, dengan hasil yang sudah selesai dapat langsung diumpankan ke alat berikutnya.

Implementasi inti bertumpu pada tiga jaminan arsitektur:

1. **Arsitektur Pipeline Terisolasi Worker**: Seluruh proses _parser_, _decoder_, dan _encoder_ yang berat dieksekusi di luar _main thread_ melalui tujuh berkas worker khusus (`audio`, `document`, `image`, `image-pdf`, `pdf-edit`, `pdf-image`, `video`).

2. **Blokir Eksfiltrasi Jaringan (`connect-src 'self'`)**: Kebijakan Keamanan Konten (CSP) menjamin bahwa meskipun terdapat dependensi yang bermasalah, peramban secara otomatis memblokir seluruh pengiriman data keluar selama konversi berlangsung.

3. **Batasan Memori & Penjadwalan Responsif**: Sistem penjadwal mendeteksi kapasitas CPU dan RAM untuk menjalankan pemrosesan paralel 2-up pada perangkat desktop, serta membatasi ukuran memori untuk melindungi perangkat seluler dari _crash_.

### Sekilas proyek

| Dimensi                     | Nilai                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| Alat konversi               | 32 alat di kategori audio, gambar, dokumen, penyuntingan halaman PDF, dan data developer           |
| Berkas Web Worker           | 7 bundel worker terisolasi (`src/lib/workers/entries/`)                                            |
| Ketergantungan server       | 0 endpoint API runtime; 100% aset statis _prerendered_                                             |
| Kebijakan Keamanan          | CSP Ketat (`connect-src 'self'`), tanpa telemetri, tanpa skrip pihak ke-3                          |
| Batas aman memori           | Batas 25 MB per berkas, batas masukan 100 MB per _batch_                                           |
| Anggaran PWA Offline        | _App shell_ tersimpan + batas _cache_ worker 50 MB                                                 |
| Pengujian & Audit           | 244 pengujian E2E Playwright, 376 audit desain/SEO, gerbang performa 17 pipeline dan memori puncak |
| Biaya _main thread_ terukur | Tugas terpanjang 0 ms pada setiap pipeline yang digerbang                                          |

### Batasan yang disengaja di luar cakupan

Converty dirancang khusus sebagai showcase rekayasa _browser-first_. Fitur OCR berbasis server untuk dokumen hasil pemindaian (_scan_) sengaja ditiadakan untuk menghindari pembengkakan ukuran bundel aplikasi. Ekspor dokumen PDF menggunakan metode penyusunan tata letak _block layout_ alih-alih mereplikasi engine cetak peramban (`window.print()`), sehingga generasi dokumen dibatasi pada karakter Latin (WinAnsi). Penggunaan pustaka FFmpeg WASM yang berat dihindari dan digantikan oleh API peramban bawaan yang ringan (WebCodecs, `AudioContext`, `createImageBitmap`).

Dua batasan dinyatakan langsung di halaman, bukan disembunyikan. Aksara non-Latin ditolak saat _parsing_ dengan pesan eksplisit: _font_ inti jsPDF adalah WinAnsi, dan _font_ Unicode ter-_subset_ adalah aset yang dimuat malas dengan pengukuran presisi tersendiri. HEIC di-decode oleh _build_ WASM (`libheif-js`), bukan pembungkus berbasis _eval_, sehingga rutenya benar-benar mengonversi di bawah kebijakan yang melarang `'unsafe-eval'`.

---

## 2. Fitur Utama

### Pengalaman Pengguna & Penerimaan Berkas

- **Penerimaan berkas universal** — antarmuka _drag-and-drop_ dengan deteksi tipe MIME dan ekstensi otomatis, yang langsung mengarahkan berkas ke pilihan format konversi yang valid.

- **Konversi _mixed-batch_** — mengonversi berbagai jenis berkas yang berbeda dalam satu antrean sekaligus tanpa perlu berpindah halaman alat.

- **Pratinjau hasil instan** — _thumbnail_ gambar real-time, penayangan halaman pertama PDF pada kanvas, serta visualisasi gelombang dan durasi audio.

- **Penyimpanan opsi lokal** — pengaturan per alat (tingkat kompresi, orientasi PDF, rentang halaman) tersimpan secara lokal di `localStorage` dengan tombol reset satu klik.

- **Progressive Web App** — aplikasi desktop dan seluler yang dapat diinstal, didukung oleh Service Worker yang menyimpan _app shell_ untuk penggunaan offline penuh.

- **Rantai hasil (_result chaining_)** — tugas yang selesai memunculkan tombol hantu yang hanya menawarkan keluaran yang sah menjadi masukan alat berikutnya, lalu meneruskan berkas tanpa perlu mengunduh atau menjatuhkan ulang. Hasil gabungan satu berkas juga dapat dirantai; arsip ZIP tidak pernah.

- **Pengalih alat** — _combobox_ bergrup dengan filter ketik di navigasi (Escape untuk menutup, tombol panah, target 44 px, pencocokan ekstensi bersama), sehingga berpindah alat tidak perlu kembali ke halaman utama.

### Rekayasa Dokumen & PDF

- **Word → PDF** — memproses struktur OOXML secara langsung (`fflate` + _parser_ tata letak kustom) dan mengalirkan posisi elemen ke dalam struktur blok `jsPDF` dan `autoTable`. _Merge_ vertikal mengikuti semantik `vMerge`, gambar dan tabel bersarang di dalam sel ikut dirender alih-alih hilang, dan apa pun yang tidak dapat digambar muncul sebagai pemberitahuan, bukan dihapus diam-diam.

- **Excel → PDF** — mengekstrak matriks data lembar kerja melalui SheetJS dan menyusun tabel PDF terstruktur.

- **PDF → Word** — mengekstrak posisi teks melalui `pdfjs-dist`, mendeteksi _gutter_ kolom sebelum mengelompokkan baris, mempertahankan tebal/miring dari nama _font_ yang ter-_resolve_, lalu menyusun elemen DOCX terstruktur menggunakan `docx`. Halaman dua kolom dibaca kolom demi kolom, bukan diubah menjadi teks berselang-seling atau tabel yang tidak pernah ada.

- **Editor halaman PDF** (`/pdf-editor`) — kisi _thumbnail_ malas dengan pengurutan ulang _drag-and-drop_ **dan** kibor, rotasi, hapus, duplikasi, serta pemulihan; satu penulisan `pdf-lib` menghasilkan keluaran. Sengaja dibuat sebagai halaman, bukan alat manifes, karena editor memiliki bentuk halaman yang berbeda dari konverter _batch_.

- **Anotasi PDF** — tiga rute tipis di atas satu pipeline `pdf-lib`: `/watermark-pdf` (teks, opasitas, rotasi, sembilan jangkar), `/page-numbers-pdf` (enam tepi, `1` / `1 / N` / `Page 1 of N`, nilai awal, lewati halaman pertama) dan `/header-footer-pdf` (teks kiri/tengah/kanan). Rentang halaman menggunakan ulang `parseRanges()` yang sudah teruji dari Split PDF.

- **Manipulasi PDF** — penggabungan PDF yang dapat diurutkan ulang (`merge-pdf`) dan pemisahan rentang halaman (`split-pdf`) yang dieksekusi melalui `pdf-lib`.

- **Gambar → PDF & PDF → JPG** — mengonversi gambar menjadi PDF tunggal atau multi-halaman; mengubah halaman PDF menjadi gambar JPEG yang digambar pada `OffscreenCanvas` dan dikirimkan sebagai berkas ZIP via `fflate`.

### Pemrosesan Media & Audio

- **Video → MP3** — mengekstrak trek audio MP4/MOV dengan `mp4box`, men-decode audio mentah melalui API `WebCodecs` bawaan peramban, dan mengodekan MP3 di luar _main thread_ menggunakan `lamejs`.

- **Transcoding Audio** — men-decode audio masukan menggunakan `AudioContext` peramban, melakukan _resampling_ ke WAV PCM 16-bit, atau mengodekannya ke MP3 pada 64/96/128/192/320 kbps yang dapat dipilih, dengan bitrate yang diminta ikut melewati protokol worker. Sumber multisaluran dijumlahkan menjadi stereo (`C·0.707 + Ls·0.5`) alih-alih kehilangan kanal tengah, dan pengukuran puncak membaca semua kanal agar berkas yang hanya berbunyi di satu sisi tidak tampak sehat.

- **Pemrosesan & Kompresi Gambar** — konversi format gambar (PNG, JPEG, WebP) serta kompresi kualitas/dimensi berbasis klien menggunakan `createImageBitmap` dan `OffscreenCanvas`.

- **Decoding HEIC** — HEIC/HEIF di-decode dengan `libheif-js`, _build_ Emscripten tanpa _glue_ berbasis _eval_, di dalam worker gambar. Modul WASM ~0,5 MB dimuat malas: tugas HEIC pertama mengunduhnya dengan ukuran yang dinyatakan di halaman, tugas berikutnya memakai _cache_. Pembungkus `heic2any` sebelumnya menyusun fungsi _dispatch_ dengan `new Function` yang diblokir kebijakan situs ini, sehingga setiap tugas HEIC selalu gagal — penggantinya diukur terhadap kebijakan tersebut, bukan diasumsikan cocok.

### Rekayasa & Jaminan Kualitas

- **Audit keamanan zero-trust** — pengujian E2E otomatis yang menjamin tidak ada permintaan HTTP POST/PUT, tanpa _request body_, dan tanpa panggilan ke domain pihak ketiga selama proses konversi.

- **Gerbang performa terkalibrasi CPU** — seluruh 17 pipeline yang digerbang diukur durasi p50/p95, _long task_, dan memori puncaknya terhadap _baseline_ yang terkalibrasi perangkat keras (`test/perf.mjs`), sehingga regresi kelas OOM menggagalkan _build_, bukan sekadar dilaporkan.

- **Suite audit desain & SEO** — 376 pengujian otomatis yang memastikan kontras WCAG AA, target sentuh minimum 44 px, navigasi kibor, mode gelap, serta metrik gaya Lighthouse pada seluruh 20 halaman _prerendered_.

- **Invarian manifes** — `TOOLS` divalidasi saat modul dimuat dan saat _prerender_: setiap pipeline, famili worker, opsi, dan batasan yang dideklarasikan harus ada, sehingga rute tidak dapat terkirim setengah terdaftar.

---

## 3. Teknologi / Tech Stack

| Lapisan                         | Teknologi                                                                             | Alasan Penggunaan                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Frontend & UI**               | SvelteKit 3, Svelte 5 (runes), TypeScript, Tailwind CSS 4, `@sveltejs/adapter-static` | Antarmuka reaktif berkinerja tinggi dengan Svelte 5 runes, _prerendered_ penuh sebagai HTML/JS statis              |
| **Status & Manifes Deklaratif** | Manifes Alat Deklaratif (`src/lib/tools/`)                                            | Sumber kebenaran tunggal (_single source of truth_) untuk rute, penanganan worker, tipe berkas, SEO, dan opsi      |
| **Sistem Worker**               | Web Workers (ES Modules), Integrasi bundel worker Vite                                | Pemrosesan di luar _main thread_ untuk mengisolasi _parsing_ dokumen dan pengodean media                           |
| **Pemrosesan PDF**              | `pdfjs-dist`, `pdf-lib`, `jspdf`, `jspdf-autotable`                                   | Penayangan PDF presisi tinggi, pembuatan PDF biner, serta manipulasi biner tingkat halaman                         |
| **Pemrosesan Dokumen**          | `docx`, SheetJS (`xlsx`), `fflate`                                                    | _Parsing_ OOXML, ekstraksi matriks XLSX, pembuatan DOCX, serta kompresi ZIP                                        |
| **Media & Audio**               | WebCodecs API, `mp4box`, `@breezystack/lamejs`, `createImageBitmap`, `libheif-js`     | _Demuxing_ dan _decoding_ perangkat keras bawaan peramban, _decode_ HEIC via WASM, serta pengodean MP3 yang ringan |
| **PWA & Offline**               | Service Worker, Pembuat manifes _cache_ `scripts/build-sw.mjs`                        | Penyimpanan _app shell_ awal dan _cache_ worker dinamis dengan batas 50 MB LRU                                     |
| **Pengujian & Audit**           | Playwright Chromium, Audit Desain/SEO Kustom, Kalibrator Performa CPU                 | Pengujian E2E komprehensif, aksesibilitas, validasi CSP, dan batas performa terkalibrasi                           |

---

## 4. Arsitektur

### Model Eksekusi

Aplikasi berjalan sepenuhnya di dalam _sandbox_ peramban. _Main thread_ mengelola antarmuka pengguna, navigasi berkas, dan indikator kemajuan, lalu melimpahkan beban pemrosesan konversi ke Web Worker yang terisolasi.

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                              MAIN THREAD PERAMBAN                              │
│  ┌────────────────────────┐    ┌────────────────────┐    ┌──────────────────┐  │
│  │ Svelte 5 UI (App Shell)│ ── │ Intake & Routing   │ ── │ Progress & Store │  │
│  └────────────────────────┘    └────────────────────┘    └──────────────────┘  │
└───────────────────────────────────────┬────────────────────────────────────────┘
                                        │ PostMessage (ArrayBuffer / Transferable File)
                                        ▼
┌────────────────────────────────────────────────────────────────────────────────┐
│                           WEB WORKERS (TERISOLASI)                             │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────┐ │
│ │ document     │ │ pdf-edit     │ │ pdf-image    │ │ video        │ │ audio  │ │
│ │ (DOCX/XLSX)  │ │ (Merge/Split)│ │ (PDF → JPG)  │ │(WebCodecs)   │ │(LameJS)│ │
│ └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘ └────────┘ │
└───────────────────────────────────────┬────────────────────────────────────────┘
                                        │
                                        ▼
┌────────────────────────────────────────────────────────────────────────────────┐
│                     BATAS KEAMANAN & BATASAN SISTEM                            │
│  • Penegakan CSP: connect-src 'self' (0 panggilan jaringan keluar)             │
│  • Batas memori: batas 25 MB per berkas / batas masukan 100 MB per batch       │
│  • Penjadwal Thread: eksekusi 2-up (desktop) / eksekusi 1-up (seluler)         │
└────────────────────────────────────────────────────────────────────────────────┘
```

### Distribusi Worker & Pipeline Pemrosesan

| Berkas Worker         | Alat yang Dikelola                                                            | Engine Inti                                               | Metode Transfer Data                |
| --------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------- |
| `document.worker.ts`  | Word → PDF, Excel → PDF, PDF → Word                                           | `pdfjs-dist`, `jspdf`, `fflate`, `docx`, SheetJS          | Transfer `ArrayBuffer`              |
| `pdf-edit.worker.ts`  | Merge PDF, Split PDF, Watermark, Nomor halaman, Header/footer, editor halaman | `pdf-lib`                                                 | Transfer `ArrayBuffer`              |
| `pdf-image.worker.ts` | PDF → JPG, _thumbnail_ editor halaman                                         | `pdfjs-dist`, `OffscreenCanvas`, `fflate`                 | `Blob` / _Transferable Streams_     |
| `image-pdf.worker.ts` | Gambar → PDF, JPG → PDF                                                       | `pdf-lib`                                                 | Transfer `ArrayBuffer`              |
| `image.worker.ts`     | Konverter Gambar, Kompresi Gambar, HEIC → JPG                                 | `createImageBitmap`, `OffscreenCanvas`, WASM `libheif-js` | `ImageBitmap` yang dapat ditransfer |
| `audio.worker.ts`     | Konverter Audio, Konverter MP3                                                | _Decoder_ `AudioContext`, _Encoder_ MP3 `lamejs`          | _Buffer_ `Float32Array`             |
| `video.worker.ts`     | MP4 → MP3, Video → MP3                                                        | `mp4box`, `AudioDecoder` WebCodecs, `lamejs`              | _Chunk_ `AudioData`                 |
| _Main Thread_         | — (seluruh alat berjalan di worker)                                           | —                                                         | —                                   |

### Strategi Penegakan Keamanan Privasi

| Area Perlindungan               | Mekanisme Penegakan                                            | Metode Validasi                                                      |
| ------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Bebas Eksfiltrasi Data**      | CSP `connect-src 'self'`                                       | Peramban menolak seluruh koneksi keluar non-origin                   |
| **Pencegahan Muatan Data**      | Pemeriksaan HTTP ketat saat pengujian E2E                      | `test/e2e.mjs` memastikan 0 permintaan POST/PUT dan 0 _request body_ |
| **Pelacakan Pihak Ketiga**      | Tanpa telemetri, _font_ diinang secara lokal                   | Pengujian E2E memverifikasi 0 koneksi domain pihak ketiga            |
| **Pencegahan Kebocoran Memori** | Pencabutan Object URL secara eksplisit (`URL.revokeObjectURL`) | Divalidasi setelah pengunduhan berkas / pembersihan tugas            |

### Model Performa & Konkurensi

- **Penjadwalan Konkurensi Berbasis Kapasitas**: Perangkat dengan RAM ≥8 GB dan ≥4 inti CPU dapat menjalankan hingga 2 tugas worker secara bersamaan; perangkat seluler atau berkapasitas rendah secara otomatis menggunakan mode sekuensial (1-up).
- **Isolasi Alur Kerja Berat**: Operasi dengan beban memori tinggi (seperti konversi video atau _parsing_ PDF besar) mendapatkan kunci eksekusi eksklusif untuk mencegah penurunan laju bingkai (_frame rate_) pada antarmuka utama.
- **Pengaliran Memori (_Memory Streaming_)**: Ekstraksi halaman PDF → JPG mengalirkan hasil JPEG secara langsung ke dalam arsip ZIP `fflate` untuk mencegah lonjakan penggunaan memori.

### Penanganan Kegagalan

| Skenario Kegagalan                | Penanganan di Sisi Klien                                                                                                                         | Dampak Pada Pengguna                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Batas Memori Terlampaui           | Pembaca masukan berkas menolak beban sebelum konversi dimulai                                                                                    | Pesan kesalahan yang jelas bahwa ukuran atau jumlah halaman melebihi batas |
| Codec Audio Tidak Didukung        | Pemeriksaan kapabilitas WebCodecs gagal secara aman                                                                                              | Petunjuk yang menginformasikan bahwa berkas video butuh _transcoding_      |
| Masukan PDF Hasil Scan            | Pemeriksaan teks mendeteksi tidak ada teks yang dapat dipilih                                                                                    | Pemberitahuan bahwa dokumen pemindaian butuh fitur OCR (di luar cakupan)   |
| Worker Crash / Out-of-Memory      | Penangan `onerror` pada worker menangkap eksepsi dan menghentikan tugas                                                                          | Konversi gagal secara terisolasi; aplikasi pada _main thread_ tetap stabil |
| HEIC di Bawah CSP yang Diterapkan | Worker gambar men-decode dengan modul WASM yang diizinkan kebijakan (`wasm-unsafe-eval`), dan asetnya dimuat malas dengan ukuran yang dinyatakan | Konversi berjalan pada kunjungan pertama, lalu offline                     |

---

## 5. Spesifikasi Teknis & Matriks Konversi

### Matriks Konverter

| Alat                                          | Engine Pipeline                                                           | Tingkat Presisi (Fidelity)    | Batasan Teknis / Kompromi                                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Word → PDF**                                | `fflate` + _parser_ OOXML → `jsPDF` + `autoTable`                         | Struktur mendekati asli       | Pengodean _font_ WinAnsi (hanya karakter Latin); _text box_ tidak diproses; gambar dan tabel bersarang dirender, yang tak tergambar dilaporkan |
| **Excel → PDF**                               | SheetJS → matriks lembar kerja → `jspdf-autotable`                        | Presisi tabel tinggi          | Nilai formula dievaluasi; grafik dan gambar ditiadakan                                                                                         |
| **PDF → Word**                                | Heuristik spasial `pdfjs-dist` (deteksi _gutter_ kolom) → penyusun `docx` | Rekonstruksi teks terstruktur | Gambar ditiadakan; tebal/miring disimpulkan dari nama _font_                                                                                   |
| **PDF → JPG**                                 | `pdfjs-dist` → `OffscreenCanvas` → ZIP `fflate`                           | Hasil gambar presisi          | Maksimal 50 halaman; teks diubah menjadi piksel                                                                                                |
| **JPG / Gambar → PDF**                        | Penyisipan gambar `pdf-lib`                                               | Kualitas asli gambar          | Dimensi halaman 1:1 atau disesuaikan ke A4; metadata dibersihkan                                                                               |
| **Merge PDF**                                 | Penggabungan halaman `pdf-lib`                                            | Salinan biner _lossless_      | Elemen formulir disalin; penanda buku kompleks diratakan                                                                                       |
| **Split PDF**                                 | Ekstraksi halaman `pdf-lib`                                               | Salinan biner _lossless_      | Metadata dipertahankan pada tiap sub-berkas hasil ekstraksi                                                                                    |
| **Editor halaman PDF**                        | _Thumbnail_ `pdfjs-dist` malas → penulisan `pdf-lib`                      | Salinan halaman _lossless_    | Satu dokumen per tugas; urutan halaman adalah urutan keluaran                                                                                  |
| **Watermark / Nomor halaman / Header-footer** | Lapisan teks `pdf-lib`                                                    | Konten tidak diubah           | Hanya _font_ standar; _watermark_ gambar ditunda                                                                                               |
| **Compress Image**                            | `createImageBitmap` → `OffscreenCanvas`                                   | Kualitas dapat disesuaikan    | Batas dimensi kanvas peramban (penyesuaian otomatis di atas 16.7 MP)                                                                           |
| **Konverter Gambar**                          | Pengodean ulang kanvas `toBlob`                                           | Presisi visual tinggi         | GIF animasi diubah menjadi bingkai pertama; tag EXIF dibersihkan                                                                               |
| **HEIC → JPG**                                | _Decode_ WASM `libheif-js` → _encode_ kanvas                              | Presisi warna tinggi          | _Decoder_ ~0,5 MB diunduh malas pada tugas HEIC pertama; Live Photo mengonversi gambar utama                                                   |
| **MP4 / Video → MP3**                         | _Demuxer_ `mp4box` → WebCodecs → `lamejs`                                 | Bitrate dapat dipilih         | Membutuhkan dukungan codec peramban; batas durasi 30 menit                                                                                     |
| **Konverter Audio / MP3**                     | _Decode_ `AudioContext` → _encode_ `lamejs`                               | 64–320 kbps dapat dipilih     | Batas durasi audio 10 menit dan _buffer_ eksekusi 200 MB; >2 kanal dijumlahkan ke stereo                                                       |

### Keputusan Desain Arsitektural

- **Penyusunan Tata Letak jsPDF vs. `window.print()`**: Meskipun `window.print()` menghasilkan tipografi yang sedikit lebih baik, metode tersebut membutuhkan dialog interaktif pengguna sehingga tidak dapat mendukung proses _batching_, pemantauan kemajuan, maupun pembuatan berkas ZIP. Penggunaan `jsPDF` memungkinkan pemrosesan _batch_ dan penanganan latar belakang secara penuh di dalam worker.
- **WebCodecs vs. FFmpeg WASM**: Ukuran bundel FFmpeg WASM mencapai 20–30 MB. Menggunakan fitur bawaan peramban `WebCodecs` untuk _demuxing_ dan _decoding_ menekan ukuran unduhan awal hingga di bawah 50 KB untuk alat media.

---

## 6. Kompromi & Keputusan Desain

| Keputusan                              | Keuntungan                                                                                 | Dampak / Biaya                                                                     | Penanganan Risiko                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Pemrosesan 100% Sisi Klien**         | Privasi mutlak, tanpa biaya server, dapat berjalan offline                                 | Tergantung pada spesifikasi CPU dan RAM perangkat pengguna                         | Batasan memori yang aman (batas 25 MB per berkas, masukan _batch_ 100 MB)                        |
| **WebCodecs Dibandingkan FFmpeg WASM** | Ukuran bundel JS sangat kecil, waktu muat cepat                                            | Tergantung pada dukungan codec peramban                                            | Pesan penanganan kesalahan yang jelas jika codec tidak didukung                                  |
| **Engine Dokumen `jsPDF`**             | Pembuatan PDF secara terprogram di dalam worker tanpa pop-up UI                            | Batasan pengodean _font_ Latin (WinAnsi)                                           | Umpan balik langsung jika karakter non-Latin terdeteksi                                          |
| **Manifes Deklaratif Tunggal**         | Navigasi, pemanggilan worker, dan metadata SEO terintegrasi                                | Membutuhkan validasi ketat saat kompilasi                                          | Pemeriksaan _build-time_ memastikan konsistensi struktur manifes                                 |
| **Penyimpanan Cache PWA Offline**      | Halaman langsung terbuka tanpa koneksi internet                                            | Menggunakan kuota penyimpanan lokal hingga 50 MB                                   | Pembersihan _cache_ worker otomatis dengan batas 50 MB LRU                                       |
| **CSP Tanpa `'unsafe-eval'`**          | Jaminan bebas eksfiltrasi ditegakkan oleh peramban, bukan oleh kepercayaan pada dependensi | Pustaka berbasis _eval_ tidak dapat dipakai, sehingga _decoder_ HEIC pertama gugur | _Decoding_ dipindah ke modul WASM yang sudah diizinkan kebijakan, diverifikasi oleh konversi E2E |

### Hal yang akan ditingkatkan untuk skala produksi lanjutan

- Mengintegrasikan **Tesseract.js WASM** untuk ekstraksi teks OCR pada dokumen PDF hasil pemindaian (_scan_).
- Menerapkan **_subsetting font_ WebAssembly** (HarfBuzz / FreeType) untuk mendukung generasi PDF berbasis aksara CJK dan non-Latin.
- Mengganti **_decoder_ HEIC** ke `ImageDecoder` WebCodecs pada peramban yang menyediakannya, sehingga modul WASM hanya menjadi cadangan.
- Memanfaatkan **pengodean perangkat keras WebGPU / WebCodecs** untuk _transcoding_ video penuh di sisi klien.

---

## 7. Kesimpulan

Converty dirancang dengan satu prinsip utama yang tidak dapat ditawar: **tidak ada satu byte pun data pengguna yang keluar dari peramban, dan tidak ada server yang memproses berkas pengguna.**

Prinsip tersebut dicapai melalui lapisan jaminan teknis:

- **Web Workers** memastikan tugas berat dieksekusi di luar _main thread_ agar antarmuka pengguna tetap lancar.
- **Content Security Policy yang Ketat** menjamin secara mutlak bahwa tidak ada data yang terkirim ke luar.
- **Manifes Deklaratif Inti** memastikan navigasi, pemanggilan worker, dan opsi berkas yang teratur dan _type-safe_.
- **Engine Peramban Bawaan (WebCodecs, `AudioContext`, Canvas)** menggantikan pustaka WASM yang berat untuk menjaga ukuran unduhan tetap minim.
- **Penyimpanan Cache Service Worker** mengubah aplikasi menjadi alat offline yang tangguh.
- **Rantai hasil** menjadikan konversi yang selesai sebagai masukan konversi berikutnya, sehingga penyuntingan PDF tetap dalam satu sesi.

Converty membuktikan bahwa aplikasi web dapat menghadirkan pemrosesan dokumen dan media berkinerja tinggi tanpa mengorbankan privasi pengguna maupun mengeluarkan biaya operasional server.

### Bacaan lebih lanjut

- [`README.md`](https://github.com/ridwanmuh3/converty/blob/main/README.md) — Memulai cepat dan gambaran proyek
- [`ROADMAP.md`](https://github.com/ridwanmuh3/converty/blob/main/ROADMAP.md) — Arsitektur, manifes inti, dan fase pengembangan
- [`src/lib/tools/`](https://github.com/ridwanmuh3/converty/tree/main/src/lib/tools) — Implementasi manifes deklaratif alat

[Kembali ke Proyek](/projects/)

© 2026 Ridwan M. Raihan. Hak cipta dilindungi undang-undang.
---
