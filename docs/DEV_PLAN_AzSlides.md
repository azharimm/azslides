# Development Plan — AzSlides MVP v1.1 (PPTX-Focused Revision)

- **Produk:** AzSlides — Open-source AI Slide Generator (EN & ID)
- **Repository & Lisensi:** `https://github.com/azharimm/azslides` (Lisensi **MIT**)
- **Domain Target:** `https://azslides.azharimm.com`
- **Stack Utama:** **Bun** + **TanStack** (Start/Router, React, TypeScript) + **Hono** (Cloudflare Workers) + **Tailwind CSS** + **shadcn/ui** + **Lucide Icons**
- **Keputusan Revisi v1.1 (10 Des 2026):** Ekspor fokus **PPTX native editable saja (Opsi 1)**. Ekspor PDF dan ZIP sumber Slidev **di-hold** dari MVP.
- **Infrastruktur MVP:** **100% Cloudflare Workers Free** (D1, KV, Queues Free 10k ops/hari, Cron Triggers). PPTX dibuat di browser user, jadi **tidak perlu VPS Render Worker, Docker Chromium, atau Cloudflare Containers**.
- **LLM Testing & Free Trial:** `TOKEN_HARBOR_API_KEY` (gateway untuk uji & jatah 1 presentasi gratis)
- **Referensi Produk & Desain:**
  - PRD: [PRD_AzSlides.md](file:///data/OpenBot/Shared/PRD_AzSlides.md)
  - Desain & Revisi Terbaru: [README.md](file:///data/shared_openbot_data/azslides-design/README.md) & mockups di `/data/shared_openbot_data/azslides-design`
  - Dev plan versi sebelumnya (v1.0, hybrid VPS + PDF) digantikan dokumen ini.

> **Konflik PRD yang disengaja:** PRD awal (9 Des) menempatkan **Slidev sebagai mesin presentasi** dan **menunda PPTX**. Keputusan user 10 Des membalik keduanya untuk MVP: preview tetap meniru tampilan 5 template desain, tetapi file keluar resmi adalah **PPTX native editable yang dibangun langsung dari JSON slide**. Teks PRD (§5, §7, F13–F14) perlu diperbarui mengikuti keputusan ini sebelum beta. Slidev PDF/ZIP masuk backlog pasca-MVP (Bagian 8).

---

## 1. Baseline Produk (Tetap dari Revisi Desain)

| Aspek                  | Baseline Implementasi                                                                 | Catatan                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Autentikasi**        | **Google OAuth only** (+ mode `SELF_HOST`)                                            | Tidak ada email/password di MVP hosted                                       |
| **Provider AI**        | **6 provider:** OpenAI, Anthropic, Google, DeepSeek, Workers AI, OpenAI-compatible    | OpenAI-compatible mendukung custom `baseUrl` + `modelName`                   |
| **Template Slide**     | **5 template (16:9):** Minimal, Technical, Editorial, Lesson (Kelas), Pitch           | Kelimanya wajib didukung engine PPTX (Bagian 4)                              |
| **Layout Slide**       | **Auto layout (default)** + override manual per slide                                 | Cover & closing tetap; AI menghindari layout sama berurutan                  |
| **Masa Aktif API Key** | **Sepanjang sesi login** + hapus saat logout / idle 12 jam / batal job / _Forget key_ | Reset timer idle 12 jam masih perlu konfirmasi (Bagian 9)                    |
| **Batas Layanan**      | **Terkonfirmasi:** 12.000 karakter, 5–10 slide, 20 deck, 100 MiB/akun                 | 1 generasi AI gratis per akun (hosted); ekspor PPTX **tidak** memakan kredit |
| **Ekspor Resmi MVP**   | **PPTX native editable** (teks, kode, diagram, speaker notes bisa diedit)             | Bukan screenshot slide; lihat Bagian 4–5                                     |

---

## 2. Keputusan Kunci Revisi v1.1

| Keputusan                | v1.0 (Lama)                             | v1.1 (Baru)                                                                  | Alasan                                                                                          |
| ------------------------ | --------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Format ekspor**        | PDF + ZIP Slidev via Chromium           | **PPTX native editable**, dibuat dari `DeckDocument` JSON dengan `pptxgenjs` | PPTX bisa diedit user; PDF hanya gambar/print; ZIP menuntut user paham Slidev                   |
| **Tempat generate PPTX** | VPS Render Worker (Docker + Playwright) | **Browser user** (lazy-load `pptxgenjs` saat user klik Export)               | Beban CPU 0% di server; tidak ada antrean; tidak perlu VPS; ekspor ulang gratis & instan        |
| **VPS Oracle Cloud**     | Wajib untuk renderer                    | **Tidak diperlukan di MVP**                                                  | Akses SSH tetap berguna untuk self-host/ops lain, bukan untuk AzSlides MVP                      |
| **PDF**                  | Fitur inti F13                          | **Di-hold** — backlog pasca-MVP                                              | Fokus user; sekaligus menghapus bottleneck Chromium 2-core                                      |
| **Sumber Slidev (ZIP)**  | Fitur inti F14                          | **Di-hold** — backlog pasca-MVP                                              | PPTX native menggantikan peran "file yang bisa dilanjutkan di luar platform"                    |
| **R2**                   | Simpan artefak PDF/ZIP                  | **Tidak dipakai di MVP**                                                     | PPTX tidak disimpan di server; deck JSON tinggal di D1. R2 dicadangkan untuk fitur gambar nanti |
| **Kuota ekspor**         | PDF dibatasi demi VPS                   | **Tidak ada kuota ekspor**                                                   | Generate lokal di browser; gagal ekspor tidak memanggil AI dan tidak memotong kredit            |
| **Cloudflare Queues**    | Job AI + job ekspor                     | **Job AI saja** (outline, generate, revise)                                  | Ekspor sinkron di client, tidak masuk antrean                                                   |

### Konsekuensi jujur yang diterima lewat keputusan ini

1. **Kemiripan visual PPTX vs preview web ditargetkan ~85–95%, bukan 1:1 pixel.** Warna, font, spacing, bullet, kode berwarna, kotak diagram, dan notes dibuat semirip mungkin, tetapi PowerPoint/Google Slides/LibreOffice punya renderer teks sendiri.
2. **Font tidak di-embed ke PPTX.** File menyebut nama font (`Plus Jakarta Sans`, `JetBrains Mono`). Di laptop penerima tanpa font itu, aplikasi akan mensubstitusi font dan layout bisa bergeser. Ini batasan umum format PPTX, bukan bug AzSlides. Di modal ekspor ditampilkan catatan singkat soal ini.
3. **Gradien kompleks (Pitch) dan grid/glow (Technical) memakai gambar latar dekoratif** yang digenerate sekali dari token tema (Bagian 4.3). Semua teks, kode, dan bentuk isi slide tetap native & bisa diedit — yang jadi gambar hanya background dekorasinya.
4. **Preview editor adalah renderer React sendiri** (CSS container units, meniru desain), bukan runtime Slidev. Jadi tidak ada ketergantungan Slidev/Playwright/Chromium sama sekali di MVP.

---

## 3. Arsitektur Sistem v1.1

```mermaid
flowchart TB
    Web["Web App (TanStack + React + shadcn/ui)<br/>Editor Preview 5 Template x 7 Layout + Presenter Mode"] -->|"HTTPS + Session Cookie"| API["API Gateway (Hono on Cloudflare Workers)"]
    Web -.->|"Lazy-load pptxgenjs saat Export<br/>DeckDocument JSON -> .pptx di browser"| PPTX["packages/pptx (TS murni):<br/>Tema, Layout Renderer, Syntax Highlight"]
    API --> D1["D1 (SQLite): Users, Sessions, Decks (content_json),<br/>Outlines, Snapshots, Credit Ledger, Jobs"]
    API --> KV["KV: Encrypted BYOK Cache (Sesi Login, Idle 12h)<br/>+ Session Revocation via keyEpoch di D1"]
    API --> Q["Cloudflare Queues: Job AI saja<br/>(outline, generate deck, revise 1 slide)"]
    Q --> AI["LLM Adapter Layer (6 Providers) + Zod Validator"]
    AI --> D1
    Web -->|"Download .pptx langsung"| User["File di laptop user<br/>(PowerPoint / Google Slides / LibreOffice)"]
```

### Keputusan Arsitektur Kunci

1. **Struktur Data sebagai Source of Truth (tidak berubah):**
   - D1 menyimpan deck sebagai JSON terstruktur (`DeckDocument`: metadata, `dlang`, `template`, `layoutMode`, array `slides`, `notes`, `preRevisionSnapshot`), bukan Markdown mentah.
   - JSON yang sama dipakai untuk **tiga output**: preview React di editor, presenter mode, dan **file PPTX**. Satu sumber kebenaran, tidak ada jalur render terpisah.

2. **Engine PPTX (`packages/pptx`) — inti revisi ini:**
   - TypeScript murni berbasis **`pptxgenjs`** (versi di-pin), tanpa Node API, tanpa filesystem, tanpa jaringan.
   - Fungsi utama berbentuk `buildPptx(deck: DeckDocument): PptxGenJS` / `exportPptx(deck): Promise<Blob>` — bisa diunit-test di Bun dengan inspeksi isi file hasil (buka sebagai zip XML / pakai `pptxgenjs` untuk verifikasi shape & teks).
   - Di web app, library di-`import()` hanya saat user klik **Download PPTX** (code-splitting), agar bundle awal tidak membengkak.
   - Ukuran slide: **13,33 × 7,5 inci (16:9)**. Semua teks menjadi textbox/shape text PowerPoint asli; kode menjadi rich-text runs berwarna; diagram menjadi shape kotak + connector; `notes` menjadi **speaker notes** PowerPoint (`slide.addNotes()`).

3. **Isolasi Keamanan (tidak berubah, malah menyusut permukaannya):**
   - Input user dan output LLM adalah data murni. Tidak ada `eval`, HTML bebas, Vue component, import dinamis, atau URL eksternal — di preview maupun di PPTX.
   - Karena tidak ada server renderer, **tidak ada permukaan serangan Chromium/VPS** di MVP. Blok kode di slide adalah teks berwarna, tidak pernah dieksekusi.
   - Editor Preview: CSS container-unit identik desain, dengan deteksi overflow `scrollHeight > clientHeight + 2` setelah `document.fonts.ready` (F07). Peringatan overflow yang sama dipakai sebagai gerbang sebelum ekspor PPTX.

4. **Proteksi API Key (BYOK) — tidak berubah:**
   - Key dienkripsi (AES-GCM / envelope encryption dengan `KEY_ENCRYPTION_SECRET`) sebelum masuk KV dengan TTL idle 12 jam (`43200s`), terikat `userId + sessionId + keyEpoch`.
   - Tidak pernah ditulis ke D1, log, analytics, file PPTX, atau pesan error. **Forget key now** / logout / batal job menaikkan `keyEpoch` sehingga key lama langsung ditolak meski replika KV belum bersih.

5. **Kontrak 1 Generasi Gratis (Atomik) — tidak berubah:**
   - Transaksi D1 `available → reserved → used` (atau kembali `available`) + _idempotency token_ per operasi.
   - Ekspor PPTX **di luar** kontrak ini: tidak butuh kredit, tidak butuh BYOK, bisa diulang sesering apa pun, dan gagal ekspor tidak menyentuh ledger.

---

## 4. Spesifikasi Engine PPTX (`packages/pptx`)

### 4.1 Pemetaan 7 Layout Desain → PPTX Native

Ukuran patokan: slide 13,33 × 7,5 inci; margin aman kiri/kanan ±0,9 inci (meniru padding 7cqw desain). Tiap slide non-cover mendapat nomor halaman `n / total` di kanan bawah (teks native, font mono kecil).

| Layout Desain | Field JSON                                        | Elemen PPTX Native                                                                                                                   | Catatan Fidelity                                                                                                                                                               |
| ------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cover`       | `kick`, `t`, `sub`                                | Textbox kick (mono, uppercase, tracking manual via spasi huruf bila perlu), judul besar, subjudul, aksen/dekorasi tema               | Judul cover dibuat terbesar per tema (Editorial paling besar, mengikuti CSS)                                                                                                   |
| `bullets`     | `kick`, `t`, `p?`, `items[]`                      | Textbox bullet PowerPoint asli (`bullet: true` / `bulletCode` per tema)                                                              | Lesson memakai nomor manual "1. 2. 3." sebagai run berwarna + teks, agar selalu benar urutannya                                                                                |
| `two`         | `kick`, `t`, `cols: [{h, items[]}, {h, items[]}]` | 2 shape rounded-rectangle (panel tema) berisi heading + bullet                                                                       | Editorial: panel transparan + garis atas hitam tebal (shape line), bukan kartu                                                                                                 |
| `code`        | `kick`, `t`, `code`, `lang?`                      | 1 shape rounded-rectangle + textbox mono berisi **rich-text runs** hasil tokenizer (keyword/string/comment/function, warna per tema) | Baris kosong dipertahankan; tidak ada syntax highlighting library eksternal — port logika `hl()` dari desain mockup ke TS                                                      |
| `diagram`     | `kick`, `t`, `nodes[]`, `edges[]`, `cap?`         | Rantai shape rounded-rectangle + connector line/arrow antar node + textbox label edge di atas garis + caption di bawah               | Batas schema: 2–5 node. Lebar tiap node dihitung dari jumlah node agar muat 13,33 inci. Spike Phase 2 memvalidasi opsi arrowhead `pptxgenjs`; fallback: garis + segitiga kecil |
| `quote`       | `kick`, `t`, `quote`, `by?`                       | Textbox tanda kutip besar berwarna tema + teks kutipan besar + atribusi                                                              | Judul slide lebih kecil & redup pada layout ini (mengikuti CSS `ly-quote`)                                                                                                     |
| `end`         | `kick`, `t`, `sub`                                | Sama seperti cover, judul lebih besar                                                                                                | —                                                                                                                                                                              |

Semua slide: `notes` → speaker notes, `kick` → baris kicker mono uppercase di atas judul (Lesson: kicker menjadi teks sans oranye tebal + badge nomor lingkaran opsional), judul → textbox bold.

### 4.2 Token Tema PPTX (dari `slides.css` desain — sumber warna resmi)

Font mapping untuk PPTX (nama font disebut, tidak di-embed): sans = `Plus Jakarta Sans` (fallback tampilan diserahkan PowerPoint), mono = `JetBrains Mono`. Ukuran font diturunkan dari ukuran container-unit CSS desain lalu dibulatkan ke tangga pt per layout (mis. body bullets ±20–24pt menyesuaikan jumlah item: makin banyak item, makin kecil — sejalan dengan deteksi overflow di editor).

| Token                                   | Minimal                                                  | Technical                                                       | Editorial                                                                            | Lesson (Kelas)                                        | Pitch                                                           |
| --------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------------- |
| Background                              | `#FFFFFF`                                                | `#0B1020` (+ bg image grid/glow)                                | `#F4F1EA`                                                                            | `#FBF6EC`                                             | Gradien `#4C1D95 → #7C3AED → #DB2777` (bg image)                |
| Teks utama                              | `#18181B`                                                | `#FFFFFF` (judul)                                               | `#111111`                                                                            | `#2A2117`                                             | `#FFFFFF`                                                       |
| Teks sekunder                           | `#52525B`                                                | `#A9B1CC`                                                       | `#3A3A3A`                                                                            | `#6B5B48`                                             | `#F3E8FF`                                                       |
| Kicker                                  | `#7C3AED`                                                | `#5EEAD4`                                                       | `#111111` (sans tebal, spacing lebar)                                                | `#C2410C` (sans tebal)                                | `#FDE68A`                                                       |
| Bullet                                  | Titik violet `#7C3AED`                                   | Diamond outline teal `#5EEAD4` (bulletCode)                     | Kotak hitam `#111111`                                                                | Nomor oranye dalam kotak `#FDE3C8`/`#C2410C`          | Titik amber `#FDE68A`                                           |
| Panel kode (bg / teks)                  | `#F6F5FA` / `#27272A`                                    | `#060914` / `#D8DEF3`                                           | `#111111` / `#F4F1EA`                                                                | `#FFFDF8` (border dashed `#E8D6BD`)                   | `#1D1040`-ekuivalen semi-transparan di atas gradien / `#FAF5FF` |
| Warna kode kw / string / komen / fungsi | `#7C3AED` / `#0F766E` / `#A1A1AA` / `#1D4ED8`            | `#C4B5FD` / `#5EEAD4` / `#6B7394` / `#93C5FD`                   | `#FFD84D` / `#9BE7C4` / `#8A8A8A` / `#FFFFFF`                                        | `#C2410C` / `#15803D` / `#A8957C` / `#7C3AED`         | `#FDE68A` / `#A7F3D0` / `#C4B5FD` / `#FBCFE8`                   |
| Panel kolom `two`                       | `#F6F5FA`                                                | Solid dari `rgba(148,163,255,.07)` di atas bg, border `#2A335C` | Transparan + garis atas `#111111`                                                    | `#FFFFFF`, border `#F1E4D0`                           | Solid dari `rgba(255,255,255,.12)`, border `#FFFFFF` 25%        |
| Node diagram                            | Putih, border `#18181B`, shadow aksen                    | `#121A33`, border `#3B4675`                                     | Hitam `#111111`, teks `#F4F1EA`                                                      | Putih, border `#F1D3B0`, pill                         | Semi-transparan terang, border putih 50%                        |
| Aksen khas                              | Bar ungu di bawah judul; lingkaran outline + titik amber | Simbol `>` sebelum kicker                                       | Garis atas hitam; segitiga hitam di pojok kanan bawah; tanda kutip crimson `#E11D48` | Strip tiga warna di atas slide; badge nomor di kicker | Lingkaran glow dekoratif (di bg image)                          |

Catatan implementasi fidelity:

- **Pitch & Technical:** background slide memakai gambar dekoratif 1920×1080 yang digenerate sekali lewat script build (`packages/pptx/scripts/generate-theme-assets`) dari token di atas — gradien diagonal Pitch; navy + grid tipis + dua glow Technical. Total aset diharapkan < 200 KB. Gambar ini **hanya latar**, tidak berisi teks.
- **Semi-transparan di CSS** (`rgba(...)` pada Pitch/Technical) dikonversi ke warna solid ekuivalen di atas background temanya, karena transparansi fill `pptxgenjs` terbatas.
- **Lesson strip atas:** 3 persegi panjang kecil berulang (`#EA580C`, `#F59E0B`, `#FDE3C8`) sebagai shape native, atau ikut bg image Lesson. Spike Phase 2 memilih yang hasilnya lebih rapi; keduanya editable/dekoratif sesuai sifatnya.
- **Minimal deco:** oval outline `#EDE9FE` + oval kecil amber `#F59E0B` sebagai shape native.
- **Editorial segitiga pojok:** shape `triangle` hitam di kanan bawah — native & bisa dihapus user bila mengganggu.

### 4.3 Batas Schema yang Mendukung PPTX Tetap Rapi

Schema Zod di `packages/shared` (satu-satunya validator, dipakai AI, editor, dan PPTX):

- `diagram.nodes`: 2–5 node; `edges` = `nodes.length - 1`; label & caption dibatasi panjang karakter.
- `bullets.items`, isi kolom `two`, dan baris `code`: dibatasi jumlah item/baris & panjang karakter per layout, mengikuti batas uji font EN/ID (bukan sekadar hitung kata).
- Teks asing (HTML, `javascript:`, URL remote, directive Slidev) ditolak schema — tidak pernah sampai ke PPTX.

### 4.4 Alur Ekspor di UI (Export Modal v1.1)

Modal ekspor disederhanakan mengikuti keputusan "PPTX saja":

1. Satu pilihan utama: **Unduh PPTX** (ikon PowerPoint/Lucide `Presentation`/`FileDown`), dengan keterangan: _"Bisa diedit penuh di PowerPoint, Google Slides, atau LibreOffice — teks, kode, diagram, dan catatan pembicara ikut terbawa."_
2. Bila ada slide overflow: tampilkan daftar slide bermasalah + checkbox konfirmasi _"Ekspor tetap"_ (perilaku desain yang sudah disetujui), blokir ekspor sampai dicentang.
3. Klik unduh → `await import('pptxgenjs')` (lazy) → `buildPptx(deck)` → unduh file bernama slug judul deck + `.pptx` (Unicode judul disanitasi aman untuk nama file).
4. Status di modal: `Menyiapkan… → Selesai` / error EN/ID + tombol _Coba lagi_. Gagal ekspor **tidak** memanggil AI, tidak memotong kredit, dan deck tidak berubah.
5. Catatan kecil di modal: _"Font Plus Jakarta Sans & JetBrains Mono membuat hasil paling mirip. Tanpa font itu, PowerPoint akan menggantinya."_

---

## 5. Struktur Proyek Target v1.1

```text
azslides/
├── package.json                  # Bun workspaces (apps/web, apps/api, packages/shared)
├── wrangler.jsonc                # Workers Free: D1, KV, Queues (AI saja), Cron Triggers
├── docker-compose.yml            # Self-host stack RINGAN: web + api + SQLite/local storage (tanpa Chromium)
├── packages/
│   ├── shared/                   # Zod schemas (Deck, Slide, Outline, 7 Layouts), i18n EN/ID, limits, tokenizer kode
│   └── pptx/                     # DeckDocument JSON -> PPTX native editable (pptxgenjs, di-pin)
│       ├── themes.ts             # Token 5 template (warna, font, bullet, kode) — dari slides.css desain
│       ├── layouts/              # Renderer PPTX per layout: cover, bullets, two, code, diagram, quote, end
│       ├── themes-assets/        # bg-pitch.png, bg-technical.png (dekoratif, digenerate dari token)
│       └── scripts/              # generate-theme-assets (jalan saat build, bukan runtime)
├── apps/
│   ├── web/                      # TanStack Start/Router + Tailwind + shadcn/ui + Lucide + tokens
│   │   ├── routes/               # /, /templates, /auth, /onboarding, /dashboard, /new, /deck/$id, /present/$id, /settings
│   │   └── components/           # SlideFrame (5 tema x 7 layout, preview), Editor, CompareDiff, KeyModal, ExportModal (PPTX)
│   └── api/                      # Hono on Cloudflare Workers
│       ├── routes/               # auth, decks, jobs, ai-key, settings, health (TANPA routes exports/render)
│       ├── services/             # llm/ (6 adapters), credit-ledger, secret-cache, quota
│       ├── queues/               # consumer: outline, generate-deck, revise-slide (TANPA export-pdf)
│       └── db/                   # Drizzle schema & migrations (D1)
└── (dihapus dari v1.0) containers/renderer/   # TIDAK ADA di MVP — lihat backlog Bagian 8
```

---

## 6. Model Data Inti (Sebagian Besar Tidak Berubah)

- **Tabel D1 Minimum:**
  - `users` (`id`, `google_sub`, `email`, `ui_lang`, `created_at`, `deleted_at`)
  - `sessions` (`id`, `user_id`, `token_hash`, `key_epoch`, `key_provider`, `key_last_active_at`, `expires_at`)
  - `credit_ledger` (`user_id`, `status`: `available|reserved|used`, `active_job_id`, `updated_at`)
  - `daily_budget` (`date_utc`, `spent_units`, `cap_units`)
  - `decks` (`id`, `user_id`, `title`, `deck_lang`, `template`, `layout_mode`, `status`: `draft_outline|ready`, `content_json`, `snapshot_json`, `deleted_at`, `updated_at`)
  - `jobs` (`id`, `user_id`, `deck_id`, `type`: `outline|slides|revise`, `idempotency_key`, `status`: `queued|outlining|writing|validating|done|failed|cancelled`, `error_code`, `created_at`)
- **Yang berbeda dari v1.0:** tidak ada kolom artefak (`artifact_r2_key`, `size_bytes` artefak), tidak ada tipe job `export_pdf|export_zip`, dan tidak ada bucket R2 di MVP. Kuota 100 MiB/akun dihitung dari total `content_json` semua deck.
- **7 Layout Slide Terstruktur (`SlideBlock`)** — sama seperti v1.0: `cover`, `bullets`, `two`, `code`, `diagram`, `quote`, `end` (field di Bagian 4.1).

### Acceptance Criteria Ekspor (pengganti F13/F14 lama)

| ID            | Kebutuhan                      | Kriteria Penerimaan                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F13-PPTX**  | Ekspor PPTX native editable    | File `.pptx` terbuka benar di PowerPoint, Google Slides, dan LibreOffice. Teks judul/isi, bullet, kode berwarna, kotak & label diagram, dan nomor halaman adalah **teks/shape yang bisa diklik dan diedit**, bukan gambar. Speaker notes tampil di panel Notes PowerPoint. Slide berurutan 16:9, tidak ada toolbar/catatan UI aplikasi di dalam slide |
| **F13b-PPTX** | Fidelity 5 template            | Sampel golden deck untuk **5 template × 7 layout** (EN & ID) lulus inspeksi visual: warna bg/teks/kicker/bullet/kode sesuai token Bagian 4.2, layout tidak meluber keluar slide pada aplikasi uji                                                                                                                                                     |
| **F14'-PPTX** | Ekspor tidak bergantung server | Ekspor berhasil tanpa memanggil API AI, tanpa antrean, dan tanpa mengubah `credit_ledger`. Gagal di tengah (mis. browser menolak unduhan) menampilkan error EN/ID + retry, isi deck utuh. Semua deck milik user bisa diekspor; deck user lain tidak dapat diakses untuk diekspor (isolasi F01 berlaku pada JSON yang dimuat editor)                   |

Overlap overflow tetap memakai aturan desain: peringatan per slide di editor, checkbox konfirmasi di modal ekspor bila user memilih ekspor tetap.

---

## 7. Roadmap Implementasi Bertahap (Phase 0–5)

### Phase 0: Setup Monorepo + Spike PPTX (Risiko Dulu)

- **Target:** Repo jalan lokal di Workers Free, dan risiko terbesar revisi ini (kualitas `pptxgenjs`) terjawab sejak awal.
- **Tugas:**
  1. Inisialisasi Bun workspace (`apps/web`, `apps/api`, `packages/shared`, `packages/pptx`) + `wrangler.jsonc` **tanpa** Containers/R2 (D1, KV, Queues, Cron).
  2. Pin versi `pptxgenjs`; **spike**: bangun satu deck contoh (tech/auth mockup dari desain) menjadi `.pptx` untuk 1 template dulu. Uji buka di PowerPoint / Google Slides / LibreOffice. Validasi: rich-text runs kode, speaker notes, bulletCode, connector diagram + arrowhead, background image, ukuran file.
  3. Bila spike menemukan batas library (mis. arrowhead), kunci fallback-nya di dokumen ini (Bagian 4.1) sebelum lanjut.
  4. Setup linting, typecheck, Vitest/Bun test, CI dasar.
- **Done criteria:** `bun run dev`, `bun test`, `bun run typecheck` hijau; spike PPTX lulus buka di 3 aplikasi uji dengan teks yang benar-benar bisa diedit.

### Phase 1: Fondasi UI, Design System, i18n EN/ID & Google Auth

- **Target:** Halaman publik, login Google, onboarding 3 langkah, pengaturan bahasa/akun berfungsi penuh. (Tidak berubah dari v1.0.)
- **Tugas:**
  1. Design tokens dari desain (`#7C3AED` violet, `#F59E0B` amber spark, `Plus Jakarta Sans`, `JetBrains Mono`), light/dark mode, `prefers-reduced-motion`.
  2. i18n terstruktur (`en` & `id`) untuk seluruh UI/status/error; pemisahan tegas `ui_lang` vs `deck_lang`.
  3. Landing Page (`/`) + Template Showcase (`/templates`) dengan contoh statis 5 template.
  4. Google OAuth (`/auth` → callback → signed `HttpOnly; Secure; SameSite=Lax` session cookie), seluruh state (`redirecting`, `cancelled`, `error`, `blocked`, `created` → `/onboarding`).
  5. Onboarding 3-Step (`/onboarding`) dan Settings: Account & Privacy (`/settings?tab=account|data`) termasuk _Sign out everywhere_ dan _Delete account_ (`DELETE`/`HAPUS`).
- **Done criteria:** F01 & F10 dasar lulus; user A tidak bisa mengakses sesi/route user B.

### Phase 2: Deck Engine, 5 Template Preview & Engine PPTX ★ Fokus Revisi

- **Target:** Pipeline tanpa AI: `DeckDocument (JSON) → Validasi → Preview React → PPTX native editable`, untuk kelima template dan ketujuh layout.
- **Tugas:**
  1. Zod schema (`packages/shared`) untuk 7 layout, batas 5–10 slide, batas isi per layout (termasuk diagram 2–5 node), sanitasi teks, penolakan kode/import berbahaya (**F06**). Port tokenizer kode (`hl()`) dari mockup desain ke TS bersama — dipakai preview **dan** PPTX agar warna konsisten.
  2. Komponen `SlideFrame` React untuk 5 tema × 7 layout, paritas visual dengan `slides.css` desain (container units), lengkap detektor overflow pasca-font (`document.fonts.ready`) (**F07**).
  3. Bangun **`packages/pptx`** sesuai Bagian 4: token tema dari CSS desain, renderer per layout (shape/textbox/connector asli), rich-text kode, speaker notes, nomor halaman, generate aset background Pitch/Technical, nama file dari slug judul.
  4. **Golden test suite PPTX:** deck fixture EN & ID (pakai contoh Auth/Git/Recursion dari desain) × 5 template. Test otomatis memeriksa: file valid (bisa dibuka `pptxgenjs`/`python-pptx`), jumlah slide = jumlah slide JSON, semua shape teks non-kosong sesuai isi, notes ada pada slide yang punya notes, **tidak ada shape gambar yang berisi teks slide** (gambar hanya bg dekoratif Pitch/Technical). Inspeksi visual manual via screenshot LibreOffice per kombinasi template×layout (**F13-PPTX, F13b-PPTX**).
  5. Integrasikan tombol ekspor sementara di komponen preview (tanpa modal final) untuk menguji alur browser: lazy `import('pptxgenjs')` → unduh `.pptx`. Ukur ukuran file & waktu generate di browser untuk deck maksimum (10 slide, kode+diagram).
- **Done criteria:** Uji PPTX lulus di **5 template × 7 layout** pada PowerPoint/Google Slides/LibreOffice; teks/kode/diagram/notes terbukti bisa diedit; ukuran file wajar (< ±1 MB untuk deck teks/kode/diagram tipikal); F06 & F07 lulus.

### Phase 3: Multi-Provider AI, BYOK Session Cache & Atomic Ledger

- **Target:** Seluruh pekerjaan AI dan manajemen kredensial + kredit gratis aman dan teruji. (Tidak berubah dari v1.0; tidak ada kaitan dengan ekspor.)
- **Tugas:**
  1. **6 Adapter LLM** (`openai`, `anthropic`, `google`, `deepseek`, `workers-ai`, `openai-compatible`) dengan structured output, sanitasi prompt injection (input = data), maks 1x _auto-repair_ untuk JSON invalid (**F06**).
  2. **Test Key & Encrypted KV Cache** terikat `userId + sessionId + key_epoch`, TTL idle 12 jam, _Forget key now_, auto-purge saat logout/batal job (**F11**).
  3. Pemetaan error provider terstandar EN/ID (`rejected`, `billing`, `model`, `rate`, `timeout`, `expired`) tanpa membocorkan key/respons mentah.
  4. **Atomic Free Credit Ledger** + _idempotency key_ per job, rate limit per akun/IP di KV, pagu harian global (**F05**).
  5. UI Settings: AI Provider & Usage (`/settings?tab=provider|usage`), grid 3×2 + modal _Forget key_.
- **Done criteria:** Uji konkurensi 2 tab tidak double-spend; audit 0 key bocor ke D1/log/file PPTX.

### Phase 4: Dashboard, Alur Buat Deck Baru & Job Queue AI

- **Target:** End-to-end input catatan → kerangka editable → generate deck via Queue, tahan refresh. (Tidak berubah dari v1.0.)
- **Tugas:**
  1. Dashboard (`/dashboard`): daftar deck privat, kuota 20 deck & 100 MiB, status draft/warning, modal _Rename_, _Duplicate_ (cek kuota), _Delete_ (**F15**).
  2. New Presentation (`/new`): mode Topik/Catatan (validasi 12.000 karakter), Audiens & Tujuan, Jumlah Slide (5–10), Bahasa Deck EN/ID, pemilih 5 Template, **Auto Layout (default)** vs manual (**F02**).
  3. Queues untuk job `outline` & `slides` + polling/SSE status (`Queued → Creating outline / Writing content → Checking structure → Preparing preview`), aman saat refresh (**F04**).
  4. Outline Review & Editor: edit judul/tujuan, reorder drag/arrow, tambah/hapus slide (5–10), override layout per slide, resume draft otomatis, regenerasi kerangka dengan BYOK (**F03**).
  5. Semua skenario gagal tanpa memotong kredit gratis + _Retry_ pada job yang sama.
- **Done criteria:** Seluruh state di `new` dan `dashboard` (4 kombinasi bahasa UI × deck) end-to-end.

### Phase 5: Editor Per Slide, Revisi AI, Presenter Mode & Ekspor PPTX Final

- **Target:** Pengalaman sunting manual, revisi selektif, presentasi browser, dan ekspor PPTX produksi. (Bagian ekspor menggantikan PDF/ZIP v1.0.)
- **Tugas:**
  1. Slide Editor (`/deck/$id`): rail thumbnail drag-reorder, canvas preview 16:9, form editor sesuai 7 layout, speaker notes, ganti template tanpa AI, autosave + fallback draft lokal non-rahasia + _Retry_ (**F08, F16**).
  2. Peringatan **Overflow** per slide + aksi _Split into two slides_ (manual) dan _Shorten with AI_ (**F07**). Bila fitur _Split_ diputuskan keluar v1, catat sebagai backlog — jangan diam-diam masuk scope.
  3. **Revisi AI 1-Slide** (BYOK wajib setelah gratis): _Shorten_, _Clarify_, _Short instruction_ (maks 200 karakter), **Before/After + diff**, cegah _silent overwrite_, snapshot pre-_Apply_ + _Undo_ (**F09**).
  4. Presenter Mode (`/present/$id`): audiens bersih, presenter view (notes, next slide, timer), navigasi keyboard, ringkasan slide (**F12**).
  5. **Export Modal PPTX final** sesuai Bagian 4.4: keterangan editable, gerbang overflow + checkbox, lazy-load `pptxgenjs`, unduh `.pptx`, error+retry EN/ID, catatan font. Tidak ada opsi PDF/ZIP (tampilkan apa adanya bila mockup desain masih menyebut PDF — copy modal diselaraskan ke PPTX).
  6. Uji ulang golden suite Phase 2 memakai deck hasil editor asli (bukan hanya fixture) untuk 5 template.
- **Done criteria:** F07–F16 (dengan F13/F14 versi PPTX) lolos uji fungsional & aksesibilitas keyboard.

### Phase 6: Security Hardening, Self-Host Ringan, Cron Cleanup & Beta Terbatas

- **Target:** Siap rilis open-source & beta undangan dengan biaya mendekati nol di luar AI gratis.
- **Tugas:**
  1. **Cron Triggers** Workers: bersihkan job gagal >24 jam, deck terhapus >24 jam, metadata diagnostik >7 hari. (Tidak ada artefak ekspor yang perlu dibersihkan — PPTX tidak disimpan server.)
  2. **Mode Self-Host (`SELF_HOST=true`)**: tanpa registrasi publik/gratis sponsor, satu workspace pemilik + BYOK penuh. `docker-compose.yml` **ringan tanpa Chromium** (web + api + SQLite/storage lokal), panduan `README.md` ≤3 langkah (**F17**).
  3. Uji penetrasi internal & audit **F01–F17** (versi PPTX): isolasi lintas user (IDOR deck/JSON), XSS/injection pada kode & diagram, 0 kebocoran key (termasuk ke file PPTX), matriks 4 kombinasi EN/ID.
  4. **Benchmark akhir:** waktu & ukuran generate PPTX di browser (deck maks), waktu/biaya AI per job, untuk menetapkan pagu harian global trial gratis. Catat hasil di repo.
- **Done criteria:** Acceptance criteria lulus, benchmark terdokumentasi, siap tag `v0.1.0-beta`.

---

## 8. Backlog Pasca-MVP (Sengaja Di Luar Scope v1.1)

| Item                                                  | Kenapa Ditunda                                                                                                                 | Syarat Masuk Lagi                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ekspor PDF**                                        | Keputusan user: fokus PPTX. PDF perlu Chromium (VPS 2-core, antrean, kuota) atau fallback print-browser yang fidelity-nya beda | Ada bukti user membutuhkannya; bila kembali, pakai jalur browser print-to-PDF atau VPS renderer terpisah — bukan menghidupkan lagi beban MVP |
| **ZIP sumber Slidev**                                 | PPTX native kini memenuhi janji "file yang bisa dilanjutkan di luar platform"                                                  | Permintaan komunitas self-host yang spesifik                                                                                                 |
| **Slidev runtime** (preview asli Slidev)              | Preview CSS sudah paritas dengan desain; Slidev menambah permukaan Vue/kompilasi tanpa manfaat MVP                             | Evaluasi arsitektur terpisah                                                                                                                 |
| **Upload/import PPTX, PDF, DOCX**                     | Di luar janji MVP; PPTX import adalah masalah konversi dua arah yang besar                                                     | Riset tersendiri                                                                                                                             |
| **Buka PPTX hasil ekspor kembali ke editor AzSlides** | Round-trip PPTX→JSON tidak lossless                                                                                            | Hanya bila ada permintaan nyata                                                                                                              |
| **Gambar AI / upload gambar ke slide**                | Memerlukan R2 + kebijakan aset; PPTX engine saat ini teks/kode/diagram saja                                                    | Fitur aset terpisah, R2 diaktifkan saat itu                                                                                                  |

Catatan: penundaan ini mengubah janji PRD §5/§7 ("unduh sumber dan PDF"). Pembaruan teks PRD mengikuti dev plan ini adalah tugas dokumentasi sebelum beta (Phase 6), bukan penghalang mulai Phase 0.

---

## 9. Estimasi Effort & Urutan Eksekusi

```mermaid
gantt
    title Alur Milestone AzSlides MVP v1.1 (PPTX-Focused)
    dateFormat  YYYY-MM-DD
    section Fondasi
    Phase 0 - Setup + Spike PPTX       :p0, 2026-12-11, 3d
    Phase 1 - UI, i18n, Google Auth    :p1, after p0, 5d
    section Mesin Inti
    Phase 2 - 5 Template + Engine PPTX :p2, after p1, 7d
    Phase 3 - 6 Provider, BYOK, Ledger :p3, after p2, 5d
    section Produk Inti
    Phase 4 - Dashboard & New Deck     :p4, after p3, 5d
    Phase 5 - Editor, Revisi, Ekspor   :p5, after p4, 6d
    section Rilis
    Phase 6 - Hardening, Self-host, QA :p6, after p5, 4d
```

> _Catatan: total ±35 hari kerja efektif untuk 1 engineer full-stack, tetapi pekerjaan lebih ringan dari v1.0 di sisi infrastruktur (tanpa Docker Chromium, tanpa antrean ekspor, tanpa VPS). Phase 2 adalah fase terberat karena fidelity PPTX 5 template — spike di Phase 0 sengaja mendahului agar risiko ini terkunci di hari-hari awal. Phase 2 & 3 bisa diparalelkan bila ada kontributor tambahan._

---

## 10. Status Keputusan

- **Terkonfirmasi:**
  1. **Acuan Produk:** Revisi desain terbaru (Google-only, 6 provider, 5 template, Auto layout default, limits 12.000 karakter / 5–10 slide / 20 deck / 100 MiB).
  2. **Repository & Lisensi:** `https://github.com/azharimm/azslides`, lisensi **MIT**.
  3. **Domain Target:** `https://azslides.azharimm.com`.
  4. **Ekspor MVP:** **PPTX native editable saja (Opsi 1)** — PDF & ZIP Slidev di-hold. Generate di browser via `pptxgenjs`; tanpa kuota ekspor.
  5. **Infrastruktur MVP:** Cloudflare Workers Free saja (D1 + KV + Queues untuk AI + Cron). **VPS tidak diperlukan** untuk MVP v1.1.
  6. **LLM Testing & Free Trial:** Menggunakan `TOKEN_HARBOR_API_KEY`.
- **Masih Perlu Dikonfirmasi Sebelum Phase 3/Beta:**
  1. **Aturan Idle 12 Jam API Key:** Apakah aktivitas mengedit/generate me-reset timer (_sliding window_), atau tetap sejak key diaktifkan.
  2. **Akses `TOKEN_HARBOR_API_KEY`** ke environment agent/staging Sova, plus endpoint/model bebasnya bila memakai format OpenAI-compatible (untuk Phase 3).
  3. **Copy modal ekspor PPTX final** (EN/ID) — diselaraskan dari mockup lama yang masih menyebut PDF.
  4. **Pembaruan teks PRD** (§5, §7, F13–F14) agar konsisten dengan keputusan PPTX-only.
- **Sudah Tidak Relevan (dari v1.0):**
  1. Akses/deploy VPS Render Worker untuk MVP — dibatalkan oleh keputusan PPTX-only. Bila PDF/ZIP kembali di backlog, keputusan VPS ditinjau ulang.
  2. Batas 1x/3x/5x ekspor PDF per hari — tidak ada lagi, karena ekspor tidak menyentuh server.
