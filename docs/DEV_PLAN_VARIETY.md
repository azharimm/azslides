# Development Plan — AzSlides Variety Pack (AI Themes, Rich Layouts & Slide Images)

- **Status:** Phase V1-V4 selesai (`AI Auto Theme + 15 Tema`, `10 Layout Isi Terstruktur`, `Gambar Slide + Kompresi + R2`, dan `Stock Photo Unsplash/Pexels`)
- **Konteks:** Lanjutan pasca-MVP AzSlides v1.1 (`azslides.azharimm.com`)
- **Tujuan utama:** Membuat hasil presentasi AI jauh lebih variatif secara visual (warna, gaya, susunan konten, dan gambar) sambil mempertahankan prinsip inti AzSlides: **preview web konsisten, anti-overflow, aman, ringan di Cloudflare Workers, dan ekspor `.pptx` 100% native editable**.

---

## 1. Ringkasan Arsitektur & Batasan Saat Ini

Saat ini ([packages/shared/src/index.ts](../packages/shared/src/index.ts), [apps/api/src/ai-service.ts](../apps/api/src/ai-service.ts), [packages/pptx/src/themes.ts](../packages/pptx/src/themes.ts)):

1. **Template terkunci pada 5 preset statis** (`minimal`, `technical`, `editorial`, `lesson`, `pitch`), wajib dipilih pengguna di `/new`.
2. **Layout isi hanya 5 jenis** (`bullets`, `two`, `code`, `diagram`, `quote`) ditambah `cover` dan `end`. Mode **Auto** sudah aktif secara default, tetapi pilihan komposisinya masih sempit.
3. **Belum ada slot gambar konten** pada `slideSchema`, `SlidePreview`, editor `DeckView`, maupun builder PPTX (gambar saat ini hanya dipakai sebagai latar dekoratif untuk `pitch` dan `technical`).
4. **Penyimpanan saat ini hanya D1 + KV** (`wrangler.jsonc` belum memakai R2 karena belum ada upload aset user).

```mermaid
flowchart LR
    A["Input / Topik"] --> B["Phase V1: AI Theme + Pustaka Tema"]
    B --> C["Phase V2: 10 Layout Isi Terstruktur"]
    C --> D["Phase V3: Slot Gambar + Kompresi + R2"]
    D --> E["Phase V4: Stock Search Unsplash/Pexels"]
    E --> F["SlidePreview + Editor + PPTX Native Editable"]
```

---

## 2. Roadmap Bertahap (Phase V1 - V4)

| Phase  | Fokus                                   | Dampak ke Variasi                                                                                          | Risiko / Ketergantungan Baru                                                      |
| :----- | :-------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| **V1** | **AI Theme + Pustaka Tema**             | Pengguna bisa pilih **Auto (AI buat palet)** atau pilih dari **pustaka tema terkurasi** (~12-16 tema)      | Perlu penjaga kontras warna (WCAG) agar teks tidak pernah pudar                   |
| **V2** | **Perbanyak Blok Layout (5 -> 10 isi)** | Tambah `stats`, `timeline`, `table`, `cards`, `callout` untuk variasi slide                                | Tambah komponen preview, form editor, dan mapper PPTX (`addTable`, shapes)        |
| **V3** | **Slot Gambar + Kompresi + Upload R2**  | Slide punya gambar nyata (`split`, `cover` hero, caption), dikompresi sebelum simpan ke R2 & masuk `.pptx` | Binding **Cloudflare R2** di prod / volume lokal di self-host                     |
| **V4** | **Stock Photo AI (Unsplash / Pexels)**  | AI otomatis mengisi foto relevan saat generate + tab cari foto di Editor                                   | API key `UNSPLASH_ACCESS_KEY` / `PEXELS_API_KEY` + fallback aman jika limit habis |

---

## 3. Detail Teknis Tiap Phase

### Phase V1 — AI Auto Theme & Pustaka Tema Terkurasi

**Tujuan:** Pengguna dapat memilih **"Auto (AI pilih)"** pada pemilih Template di `/new` agar AI menentukan mood dan palet warna sesuai topik, **atau memilih langsung dari pustaka tema terkurasi** yang lebih kaya (diperluas dari 5 menjadi ~12-16 tema siap pakai).

1. **Perubahan Skema (`@azslides/shared`)**
   - Tambah dukungan `template: "auto" | TemplateId` pada `createDeckInputSchema`:
     - **`"auto"`:** AI menghasilkan `themeTokens` khusus sesuai topik dan audiens.
     - **Pustaka Tema (`TemplateId`):** Perluas daftar preset terkurasi dari 5 (`minimal`, `technical`, `editorial`, `lesson`, `pitch`) menjadi **12-16 tema** lintas mood terang/gelap (mis. _Startup Dark_, _Ocean Slate_, _Warm Paper_, _Sage Academic_, _Terracotta Editorial_, _Monochrome Mono_, _Forest Pine_, _Sunset Pitch_) yang tetap kompatibel mundur dengan 5 ID lama.
   - Definisikan `customThemeSchema` yang ringan dan aman (token terstruktur, bukan CSS bebas):
     - `mode`: `"light" | "dark"`
     - `bg`: hex 6 digit (`#RRGGBB`)
     - `ink`, `sub`: warna teks utama & sekunder
     - `accent`, `accentSoft`: warna aksen utama & latar lembut
     - `surface`: warna kartu/panel (`panelBg`, `codeBg`)
     - `radius`: `"sharp" | "soft" | "pill"`
     - `deco`: `"none" | "strip" | "rule" | "circles" | "corner" | "glow"`
2. **Penjaga Kontras & Normalisasi (`normalizeThemeTokens`)**
   - Model AI kecil/gratis terkadang memilih warna teks yang terlalu tipis di atas latar.
   - Fungsi deterministik di `@azslides/shared` menghitung rasio kontras relatif (`ink` vs `bg`, `sub` vs `bg`, `accent` vs `bg`): jika `< 4.5:1` untuk teks utama, sistem otomatis menyesuaikan kecerahan warna atau fallback ke pasangan aman.
3. **AI Prompt (`apps/api/src/ai-service.ts`)**
   - Ketika `template === "auto"`, AI diminta mengembalikan `themeTokens` bersamaan dengan metadata deck.
4. **UI Pemilih Tema (`/new`) & Editor (`DeckView.tsx`)**
   - `/new`: Tampilkan kartu utama **"Auto (AI pilih)"** di sebelah opsi **Pilih dari Pustaka** (5 tema unggulan langsung tampil + tombol/panel _Lihat semua pustaka tema_ agar UI tetap ringkas).
   - `SlidePreview.tsx`: baca `customTheme` / token pustaka lalu set CSS variables (`--sl-bg`, `--sl-ink`, `--sl-sub`, `--sl-accent`, `--sl-panel`, `--sl-radius`) di wrapper `.sl`.
   - `DeckView.tsx`: di toolbar Editor, pengguna bisa ganti ke preset pustaka mana saja, klik **Acak/Ubah Warna**, atau edit warna aksen/mode tanpa memanggil AI ulang.
   - `packages/pptx/src/themes.ts`: fungsi `resolvePptxTheme(deck)` yang mengonversi seluruh preset pustaka & `customTheme` ke `PptxTheme` (termasuk warna syntax highlight kode untuk mode gelap vs terang).
5. **Testing V1**
   - Unit test kontras, validasi hex `customThemeSchema`, dan kelengkapan semua preset pustaka.
   - Golden PPTX test dengan custom light, custom dark, dan preset pustaka baru.

---

### Phase V2 — Perluasan Kamus Blok Layout (Dari 5 ke 10 Layout Isi)

**Tujuan:** Mengurangi pengulangan slide bullet dengan menambah 5 layout terstruktur baru yang paling sering dipakai dalam presentasi profesional.

1. **Layout Baru di `slideSchema` (`@azslides/shared`)**
   - **`stats`** (angka/KPI sorotan): `items: Array<{ value: string; label: string; note?: string }>` (2-4 kartu). Cocok untuk dampak, angka benchmark, ringkasan metrik.
   - **`timeline`** (alur kronologis/langkah): `steps: Array<{ step?: string; title: string; detail?: string }>` (3-5 langkah). Lebih naratif daripada `diagram` node pendek.
   - **`table`** (tabel perbandingan terstruktur): `headers: string[]` (2-4 kolom), `rows: string[][]` (2-5 baris). Validasi jumlah sel konsisten dengan `headers.length`.
   - **`cards`** (grid 2-4 kartu fitur/konsep): `cards: Array<{ tag?: string; title: string; body: string }>` (2-4 kartu).
   - **`callout`** (pernyataan kunci + poin pendukung): `highlight: string`, `points?: string[]` (1-3 poin singkat).
2. **Aturan AI (`ai-service.ts`)**
   - Perbarui `LAYOUT_SPEC` dan `outlineSchema` agar AI mengenal 10 layout isi dan memilih yang paling relevan (misalnya angka -> `stats`, perbandingan -> `table` atau `two`, langkah kerja -> `timeline`).
   - Pertahankan aturan **tidak boleh dua layout identik berurutan** dan validasi batas teks tiap slot agar tetap muat 1 slide.
3. **Web Preview, Editor & Presenter**
   - `SlidePreview.tsx`: render masing-masing layout dengan CSS container units (`cqw`/`cqh`) agar ukuran sama persis di thumbnail, editor, dan layar presentasi, serta tetap bekerja dengan deteksi overflow (`scrollHeight > clientHeight`).
   - `DeckView.tsx`: tambah form edit terstruktur untuk 5 layout baru + tombol konversi antar-layout yang masuk akal (misalnya `bullets` <-> `cards` / `timeline`).
   - `NewDeck.tsx`: perbarui pemilih `manualLayout` atau tetap fokus pada mode Auto sebagai pilihan utama.
4. **PPTX Builder (`packages/pptx/src/build.ts`)**
   - Implementasi native PowerPoint untuk kelima layout:
     - `stats` & `cards`: `addShape` + `addText` sejajar dalam grid simetris.
     - `timeline`: garis/konektor horizontal + node nomor + judul & detail di bawahnya.
     - `table`: `slide.addTable(...)` native PowerPoint dengan warna header dari `theme.accent` / `theme.panelBg`.
     - `callout`: panel sorotan aksen di kiri/atas + poin pendukung di kanan/bawah.
5. **Testing V2**
   - Schema validation (batas baris/kolom/karakter + anti-XSS pada semua field baru).
   - Overflow test di browser & validasi struktur PPTX dengan `python-pptx` (pastikan tabel, shape, dan teks benar-benar editable).

---

### Phase V3 — Dukungan Gambar Slide (Layout Media, Upload & Penyimpanan)

**Tujuan:** Menambahkan gambar pada slide (preview, editor, presenter, dan tertanam di dalam file `.pptx`) tanpa mengorbankan keamanan atau membuat server berat.

1. **Skema Gambar di Slide (`@azslides/shared`)**
   - Tambah objek opsional `media` pada `cover`, `bullets` (mode split), atau tambah layout khusus **`split`** (`image` di kiri/kanan + judul/poin di sisi sebaliknya) dan **`media`** (gambar fokus + judul + caption):

     ```ts
     media: {
       assetId: string;      // ID aset terkelola AzSlides (bukan URL bebas sembarangan)
       alt: string;
       caption?: string;
       position?: "left" | "right" | "cover";
       fit?: "cover" | "contain";
     }
     ```
   - Alasan memakai `assetId` (bukan URL eksternal acak): mencegah **SSRF**, mencegah **broken hotlink** saat presentasi, menghindari error **CORS** saat browser mengambil byte gambar untuk dimasukkan ke `.pptx`, dan menjaga CSP tetap ketat (`img-src 'self' data: blob:`).
2. **Penyimpanan Aset & Kompresi Sebelum Upload ke R2**
   - **Produksi (Cloudflare):** Tambahkan binding **Cloudflare R2** (`ASSETS_BUCKET`) di `wrangler.jsonc` + tabel metadata `deck_assets` di D1 (`id`, `user_id`, `deck_id`, `mime`, `bytes`, `source`, `credit`, `created_at`).
   - **Self-host (Docker):** Simpan file di volume lokal `/data/uploads/...` melalui adapter `AssetStore` yang seragam dengan R2.
   - **Kompresi Otomatis Sebelum Upload ke R2 (tanpa dependensi berat di Worker):**
     - **Upload manual (kompresi di browser):** Sebelum mengirim `POST /decks/:id/assets`, browser otomatis mengecilkan dimensi gambar lewat `<canvas>` / `OffscreenCanvas` (maksimum sisi terpanjang `1600px`, menjaga rasio asli) dan mengompresi menjadi **JPEG kualitas `0.82`** (atau **PNG** terkompresi hanya bila gambar memiliki transparansi/alpha) sehingga foto 4-8 MiB menyusut menjadi **~120-350 KiB** sekaligus 100% kompatibel dengan `pptxgenjs` / PowerPoint / LibreOffice.
     - **Stock fetch (V4 di Worker):** Mengambil varian terkompresi langsung dari CDN Unsplash/Pexels (`w=1280`, kualitas ~80%, ~80-200 KiB), bukan file RAW resolusi penuh.
   - **Kuota, Validasi & Pembersihan:**
     - Validasi magic bytes di server (hanya `image/jpeg`, `image/png`, `image/webp`; **tolak SVG** untuk mencegah XSS).
     - Batas keras di server setelah kompresi (mis. `<= 2 MiB` per file, maks `8` gambar per deck), dan hitung total ukuran aset ke kuota akun `100 MiB`.
     - Tambahkan penghapusan objek R2 yatim ke Cron harian (`cleanup.ts`) saat deck dihapus.
3. **Alur Upload & Ekspor PPTX**
   - **Endpoint API:** `POST /decks/:id/assets` (multipart upload terautentikasi & cek kepemilikan deck) dan `GET /assets/:assetId` (cek otorisasi pemilik deck / preview aman, kembalikan file dengan `Cache-Control: private` & `Content-Type` aman).
   - **Editor (`DeckView.tsx`):** Panel upload/ganti/hapus gambar pada slide yang mendukung media (menampilkan ukuran file sesudah kompresi), pilih posisi kiri/kanan, dan isi `alt` / `caption`.
   - **Ekspor PPTX (`pptx-download.ts` + `packages/pptx`):** Sebelum memanggil `deckToPptxBytes`, browser mengambil gambar dari `/assets/:assetId` (satu origin, tanpa masalah CORS), menormalkan format ke JPEG/PNG bila ada WebP, lalu `slide.addImage({ data, x, y, w, h, sizing })` agar gambar tertanam penuh di `.pptx` dan bisa dibuka offline di PowerPoint.

---

### Phase V4 — Otomatisasi & Pencarian Gambar Stock (Unsplash / Pexels)

**Tujuan:** Saat pengguna men-generate presentasi baru, AI otomatis mengisi foto yang relevan dari **Unsplash / Pexels** di 1-3 slide kunci (misalnya `cover` atau `split`), dan pengguna juga dapat mencari/mengganti foto stock langsung dari Editor.

1. **Integrasi Provider Stock (Unsplash & Pexels)**
   - Worker memakai secret opsional `UNSPLASH_ACCESS_KEY` dan/atau `PEXELS_API_KEY` (satu atau keduanya aktif; jika satu limit habis otomatis fallback ke penyedia lain).
   - **Saat Generate Deck (`queue-consumer.ts`):** AI menghasilkan `imageQuery` berbahasa Inggris per slide yang cocok diberi visual. Worker mencari foto orientasi `landscape`, mengunduh varian terkompresi (`w=1280&q=80&fm=jpg&fit=max` di Unsplash atau `auto=compress&cs=tinysrgb&w=1280` di Pexels, ~80-200 KiB), memvalidasi magic bytes + ukuran, lalu menyimpannya ke **R2** (atau `/data/uploads` di self-host) beserta kredit fotografer di `caption` / `credit`.
   - **Di Editor (`DeckView.tsx`):** Tambah tab **Cari Foto (Unsplash/Pexels)** di sebelah tab **Upload Gambar** lewat endpoint `GET /stock/search?q=...` agar pengguna bisa mengganti gambar slide dalam 1 klik.
   - _(AI Image Generation ditunda sebagai fase opsional terpisah di masa depan jika suatu saat dibutuhkan)._

**Guardrails V4:**

- **Selektif, tidak semua slide bergambar:** Slide bertipe `code`, `diagram`, `stats`, atau `table` tetap bersih tanpa foto agar informasi teknis mudah dibaca. AI hanya menambahkan gambar di `cover` dan 1-3 slide `split`/`media`.
- **Degradasi halus (graceful fallback):** Jika API stock belum dikonfigurasi, limit habis, atau gagal, job pembuatan deck **tidak boleh gagal**; slide otomatis turun ke layout teks (`bullets`/`callout`) tanpa gambar.
- **Kepatuhan Atribusi & Privasi:** Hanya kirim `imageQuery` pendek ke Unsplash/Pexels (bukan teks catatan rahasia pengguna), dan simpan nama fotografer + sumber (`Unsplash` / `Pexels`) untuk kredit yang rapi.

---

## 4. Keputusan yang Sudah Dikunci & Konfirmasi Sebelum `GO`

### Keputusan Terkonfirmasi

1. **Tema (V1):** Mendukung **dua opsi** — pengguna bisa memilih **Auto (palet dibuat AI)** atau **pilih dari pustaka tema terkurasi** (~12-16 tema).
2. **Sumber Gambar (V3-V4):** **Upload manual + Stock Search (Unsplash / Pexels)** (baik otomatis saat generate maupun cari manual di Editor).
3. **Cloudflare R2 & Kompresi (V3-V4):** Pakai **Cloudflare R2** (`ASSETS_BUCKET`) dengan **kompresi ukuran gambar sebelum upload ke R2** (client-side resize + kompresi JPEG/PNG untuk upload manual; preset terkompresi `w=1280` untuk fetch Unsplash/Pexels).

### Satu Hal Sebelum `GO`

- **Urutan eksekusi:** Apakah kita mulai bertahap **V1 -> V2 -> V3 -> V4** satu per satu dengan test + verifikasi di tiap phase (rekomendasi), atau ada urutan lain? Dan silakan beri **`GO`** jika siap saya mulai implementasi **Phase V1**.
- _(Catatan untuk Phase V3-V4 nanti: kita perlu mengaktifkan bucket R2 `azslides-assets` di akun Cloudflare serta menyiapkan API key Unsplash dan/atau Pexels saat masuk V4)._
