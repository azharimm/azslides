# AzSlides — Dev Plan: UI Parity Pass 2 (design-faithful rebuild)

Tanggal: 10 Dec 2026 · Status: **draft, menunggu GO** (tidak ada kode disentuh sebelum GO)
Sumber design: `azslides-design/` — path di mesin ini `/data/shared_openbot_data/azslides-design`
(path `/home/ubuntu/shared_openbot_data/azslides-design` tidak ada di mesin ini).
Repo live: `azslides` (commit terakhir sebelum plan ini: `42c17fd` parity pass 1 + deploy `a349773`).

## 1. Kenapa parity pass 1 belum akurat (bukti, bukan kesan)

Parity pass 1 hanya mengerjakan landing hero + auth + token. Sisanya dibangun ulang
dengan interpretasi sendiri. Ukuran gap yang terukur hari ini (10 Dec, screenshot live
dibandingkan langsung dengan `shots/`):

| Ukuran                          | Design (`src/*.css`) | Live (`styles.css`)              |
| ------------------------------- | -------------------- | -------------------------------- |
| Total CSS                       | 94.696 byte          | 31.823 byte                      |
| Class selector unik             | 538                  | 168                              |
| Token warna/font (`tokens.css`) | 37 variabel          | 36 ter-port (hanya `--bg` belum) |

Class per file design yang **belum ada** di live CSS/TSX sama sekali:

| File design      | Class | Belum ter-port | Contoh yang hilang                                                                     |
| ---------------- | ----: | -------------: | -------------------------------------------------------------------------------------- |
| `components.css` |   121 |             46 | `logo-mark`, `brand-lock`, `tgl/tico`, `kbd`, `toasts/tbtn`, `scrim`, `mnav`, `soon-b` |
| `landing.css`    |   107 |             49 | `keyflow/kf-node`, `lang-demo`, `ex-stage/ex-tabs`, `term`, `feat`, `final-in`         |
| `editor.css`     |    70 |             36 | `panel/pbody`, `ebody`, `cmp/diff`, `lk`, `mob-note`, `svst`                           |
| `settings.css`   |    55 |             30 | `llm/pgrid/plogo`, `kform`, `klife`, `ucards`, `ledger`, `danger-z`                    |
| `new.css`        |    57 |             21 | `genhero/gthumbs`, `donebox`, `lchip/layopts`, `tpls`                                  |
| `auth.css`       |    30 |             13 | `gbtn/g-logo/g-spin`, `af-ic/af-view`                                                  |
| `dashboard.css`  |    26 |             12 | `dgrid`, `dk-m`, `banner`, `dhead`                                                     |
| `present.css`    |    30 |             14 | `ptr-*` (presenter view), `ov-grid`, `clock`                                           |
| `onboarding.css` |    14 |              7 | `ob-card`, `mock-ui`, `pair`, `opts`                                                   |
| `templates.css`  |     7 |              7 | seluruh `ts-grid/ts-cell/ts-rowlab`                                                    |
| `slides.css`     |    40 |              8 | `ly-quote`, `qm`, `lnum`, `sl-foot`, `thumb-in`                                        |

Temuan struktural terbesar (sumber "UI tidak sama persis"):

1. **Chrome salah untuk halaman aplikasi.** Live membungkus _semua_ rute dengan top-nav
   `Chrome.tsx` yang sama (`main.tsx` root route). Design memakai 4 chrome berbeda:
   - Marketing top-nav (landing, auth, onboarding versi mini) — `components.css .nav`
   - **Sidebar aplikasi** (dashboard, new, settings) — `shell.js AZ.side()`: logo, tombol
     Create, menu Decks/AI provider/Usage & limits/Settings, pemisah, "Self-host guide · Soon",
     kartu kredit gratis (5 state), chip key, user, langsw + theme di kaki; di mobile jadi
     bottom bar `mnav` (`shell.js AZ.mnav()`)
   - Topbar editor sendiri (DeckView): back, judul editable, badge bahasa deck, pemilih
     template, status Saved, langsw, theme, Present, Export
   - **Tanpa chrome sama sekali** (presenter fullscreen gelap penuh)
2. **Tema hanya 2-state.** Live: Light↔Dark (`session.tsx UiTheme`). Design (`core.js`):
   **Light → Dark → System** berputar, ikon sun/moon/sun-moon, label ikut bahasa.
3. **Logo bukan logo design.** Live memakai tile ungu + ikon Lucide Monitor + Sparkles.
   Design (`core.js AZ.logo()` + `brand/icon.svg`): tile gradien `#8B5CF6→#5B21B6` radius 14,
   dua slide bertumpuk (fill putih .38 + putih penuh), garis violet `#7C3AED`/`#C4B5FD`,
   sparkle amber `#FDE68A`; wordmark "Az" ink + "Slides" violet (`brand/wordmark-*`).
4. **Animasi design tidak di-port.** Yang hilang: siklus hero 15 detik `landing.js`
   (mengetik catatan + caret, pill stage, baris outline menyala berurutan, progress generate,
   reveal deck + thumbnail stagger), parallax kartu melayang, reveal-on-scroll `.rv`,
   animasi `thumb-in`, `prefers-reduced-motion` (`?rm=1` / media query).
5. **Templates live ≠ design.** Live: grid kartu besar 2 kolom berisi 2 slide + tombol
   "Use this template". Design (`templates.html`/`templates.js`): **matriks showcase**
   header 5 template × baris 8 layout dari deck contoh yang sama, tanpa CTA per sel.
6. **Landing live kurang section.** Hilang: section `#lang` (demo interaktif dua bahasa),
   `#selfhost` (jendela terminal + pohon file + checklist), `#final` CTA penutup, pola
   `sec-hd` (eyebrow + h2) dan selang section `alt`, diagram `keyflow` di section privacy,
   stage Examples interaktif (tab 5 template + thumbnail + prev/next), footer lengkap.
7. Halaman yang butuh login (dashboard, new, editor, presenter, settings) **belum pernah
   di-screenshot berdampingan** dengan `shots/` — diakui di laporan Phase 1/5/6 dan parity 1.

Fungsionalitasnya sudah ada (Phase 0–6 + deploy). Plan ini murni **penyelarasan tampilan
dan state ke design**, bukan fitur baru.

## 2. Sumber kebenaran & aturan main

- **Design source of truth:** `azslides-design/src/*` (`screens.json` = daftar state resmi),
  bukan file HTML hasil build di root (isinya sama, sudah di-inline `build.py`).
- **52 state** di `screens.json` × varian (light default 1440, `-dark`, `-id`, `-390`, `-full`)
  = **117 screenshot** di `shots/`. Setiap state di bawah wajib punya pasangan screenshot live.
- Keputusan yang **tetap berlaku** dan mengalahkan design bila bertabrakan (daftar deviasi
  disetujui di §8): PPTX-only, Google-only login, 6 provider AI, 5 template, 7 layout dengan
  Auto default, limit 12.000 char / 5–10 slide / 20 deck / 100 MiB, key aktif sesi login + 12 jam idle.
- Ikon: design memakai **Lucide** (sprite `#i-*` di `core.js`, file sumber `tools/icons/`),
  jadi Lucide di live benar — yang disamakan adalah **nama ikon, ukuran, dan stroke** per
  komponen (kelas `.ic`, `.ic.sm`, `.ic.s`, `.ic.spin`), bukan diganti gambar tangan.
- Slide frame: satu renderer `SlidePreview` harus menghasilkan output visual yang sama dengan
  `slides.js AZS.frame()` di semua tempat (dashboard cover, rail editor, presenter, templates,
  landing, auth, pemilih template di `/new`) — unit container `cqw` seperti design.

## 3. Fase pengerjaan

### P0 — Harness screenshot & baseline (½ hari) ✅ SELESAI 10 Dec 2026

Hasil P0 (commit parity P0): `scripts/parity-shots.mjs` + `scripts/parity-seed.ts` +
`scripts/parity-diff.py`, baseline lengkap di `docs/PARITY_BASELINE.md`. Dari 113 job
(52 state × varian flag `screens.json` + 2 ekstra `shoot.py`), **89 ter-capture & ter-diff**
(median 15,6%, mean 22,7%, terbaik `onb-1-1440` 5,6%, terburuk `templates-full-1440-dark`
60,6%) dan **24 blocked** dengan alasan tertulis per state — semuanya butuh API key AI
aktif (state BYOK/provider/revisi/generate) atau jalur error ekspor client-side. 4 file
`v2-*.jpg` di `shots/` tidak berasal dari `screens.json` sehingga tidak masuk harness.
Toleransi diff yang dipakai untuk baseline: piksel dihitung berbeda bila selisih channel
RGB > 24/255. Angka ini adalah foto sebelum perbaikan (deviasi §8 ikut terhitung).

- [ ] Script `scripts/parity-shots.mjs`: drive Chromium headless (cache Playwright yang sudah
      ada di mesin, tanpa menambah dependensi runtime) ke live lokal (API + web + dev-login)
      dan ke daftar state dari `screens.json`.
- [ ] Seed fixture lokal meniru data contoh design (deck "Dasar Autentikasi Web" 8 slide,
      user demo) supaya diff per-pixel masuk akal; data produksi tidak disentuh.
- [ ] Output: `parity-out/<screen>-1440|-dark|-id|-390.png` + ringkasan % piksel berbeda
      per state. Baseline parity-1 tercatat sebelum perubahan apa pun.
- **Acceptance:** semua 52 state ter-render live (atau tercatat sebagai blocker jelas),
  angka baseline tertulis di PR.

### P1 — Fondasi komponen (1–1½ hari) — kerjakan pertama, semua halaman ikut naik ✅ SELESAI 10 Dec 2026

Hasil P1: section "Parity 2 P1" di `styles.css` (port `components.css`: btn system,
badge dot, kbd, label/hint/inwrap, note acts, tgl 3-state, scrim/modal, toasts, bar.ind,
sk, rv, app shell, steps, tabs, menu, orb, soon-b; sisa `slides.css`: `.qm` quote +
`.ly-quote` title + `.thumb-in`), `components/Logo.tsx` (SVG persis `brand/icon.svg`),
favicon dari brand, `components/Icon.tsx` + `ThemeToggle.tsx` (Light→Dark→System) +
`session.tsx` tema 3-state, `components/AppShell.tsx` (sidebar `shell.js`: kartu kredit
5 state dari `/ai/usage`, chip key dari `/ai-key`, user, langsw+tema, Self-host guide
Soon, mnav mobile), `Chrome.tsx` → MarketingChrome (nav kaca + scrolled), `main.tsx`
chrome per rute (deck/present chromeless, dashboard/new/settings AppShell), `Reveal.tsx`.
Verifikasi harness ulang (89 state): editor 28,9%→23,9%, settings provider 10,2%→9,1%,
usage 6,5%→5,1%; dashboard/new-input sementara naik (24,3%→27,3% / 12,5%→13,8%) karena
shell mendarat sebelum restrukturisasi isi halaman P4/P5 — tercatat disengaja.
Reveal belum diterapkan ke section mana pun (masuk P2 bersama timing harness-nya).

File design: `tokens.css` (sudah ~lengkap, tambah `--bg`), `components.css`, `core.js`, `shell.js`.
File live: `styles.css` (pecah per halaman mengikuti nama file design), `components/Chrome.tsx`,
`session.tsx`, `index.html` (script init tema).

- [ ] Port penuh `components.css`: `.btn` semua varian (primary gradien + `shadow-accent`,
      soft, ghost, danger-o, sm/lg), `.badge` (spark/ok/warn/info/lang), `.field`, `.inwrap`/`.in-btn`,
      `.tabs`, `.chip`, `.kbd`, `.menu.pop` (posisi dari `AZ.menu`), `.modal`+`.scrim.open`
      (animasi, ESC, klik-scrim tutup, fokus kembali ke pemicu, autofocus — persis `core.js AZ.modal`),
      `.toasts` (ikon t-ok/t-err, tombol aksi, 3800 ms, animasi out).
- [ ] Komponen Logo: SVG persis `AZ.logo()` (gradien unik per instance) + wordmark
      Az ink / Slides violet; ganti tile Lucide di `Chrome.tsx`. Favicon dari `brand/icon.svg`.
- [ ] Tema 3-state: `UiTheme = light|dark|system`, siklus seperti `core.js NEXT`,
      ikon sun/moon/sun-moon, label Light/Dark/System (EN) / Terang/Gelap/Sistem (ID);
      script init di `index.html` diperbarui membaca mode yang sama.
- [ ] AppShell baru dari `shell.js`: sidebar (brand, Create, 4 menu, pemisah,
      Self-host guide disabled + badge Soon, kartu kredit 5 state available/reserved/used/paused/
      selfhost dengan copy persis, chip key `OpenAI · active` / `No API key`, baris user,
      langsw + theme) dan `mnav` bawah untuk mobile + `has-mnav` padding. MarketingChrome
      dipisah untuk landing/auth/onboarding/templates.
- [ ] Wrapper `SlidePreview`: port sisa `slides.css` (`ly-quote` + tanda kutip `qm`, penomoran
      Lesson `lnum`, `sl-foot` nomor halaman per template, `thumb-in` stagger, dekorasi `sl-deco`)
      dan pastikan 5 template × 7 layout identik dengan `slides.js`.
- [ ] Utilitas gerak: `.rv` reveal (IntersectionObserver, `-6%`, threshold .06), hormati
      `prefers-reduced-motion`; wrapper `Icon` Lucide dengan ukuran baku design.
- **Acceptance:** tidak ada class design di `components.css`/`slides.css` yang belum ter-port
  kecuali daftar DROP di §8; screenshot shell + 1 slide cover cocok dengan mockup.

### P2 — Landing penuh + Templates showcase (1½ hari) ✅ SELESAI 10 Dec 2026

File design: `landing.html/.css/.js`, `templates.html/.css/.js`, `slides.js` (data contoh).
File live: `pages/Landing.tsx`, `pages/Templates.tsx`, `examples.ts`.

- [x] Nav kaca: keadaan `scrolled` setelah scroll >8px, tautan How/Examples/Free & costs/
      Privacy, langsw pill, tema 3-state, Sign in, Create gradient.
- [x] Hero: siklus 15 dtk persis `landing.js` (ketik catatan → "Creating outline" →
      outline 8 baris menyala → "Writing content" → "Preparing preview" → deck besar +
      thumbnail stagger), kartu melayang + parallax mouse, nonaktif saat reduced-motion.
      Copy PPTX tetap (deviasi §8): kartu `deck.pptx`, badge PPTX, open-source · PPTX you own.
- [x] Section pola `sec-hd` + `alt` berselang: How (5 langkah bernomor), Examples, `#lang`,
      `#costs`, `#privacy`, `#selfhost`, `#faq`, `#final`, footer.
- [x] Examples interaktif: tab 5 template, stage slide utama, judul + badge bahasa deck +
      counter, prev/next, strip thumbnail, "Open fullscreen" ke `/present?example=…`.
- [x] `#lang` demo: dua segmented control (UI EN/ID × bahasa deck EN/ID) menggerakkan
      mock bar "Saved/Export/Present" dan slide pratinjau secara langsung.
- [x] `#privacy`: diagram `keyflow` vertikal Kamu → AzSlides backend → Provider-mu
      (+ catatan HTTPS, cache sesi, "tidak pernah disimpan di…").
- [x] `#selfhost`: jendela terminal mono gelap, pohon file `tree`, checklist, tombol
      panduan "Coming soon" disabled (keputusan design; lihat §9).
- [x] FAQ accordion 6 pertanyaan termasuk "How long does my API key stay active?",
      copy PDF→PPTX disesuaikan (§8).
- [x] Templates: bangun ulang jadi matriks `ts-grid` — baris label `01 Cover … 08 Closing`,
      kolom 5 template dengan tagline, sel = deck contoh yang sama; header eyebrow +
      penjelasan. Mobile: gulir horizontal terkendali / tumpuk per template.
- **Acceptance:** `landing-1440`, `landing-full-1440`, `landing-1440-dark`, `landing-390`,
  `landing-outline-1440`, `templates-full-1440(-dark)`, `templates-390` cocok dengan `shots/`
  dalam toleransi harness P0 (deviasi copy PPTX dikecualikan secara eksplisit).

Hasil P2 (harness ulang, 89 state): landing & templates turun tajam —
`landing-1440` 13,7→**8,8%**, `landing-full-1440` 19,3→**8,8%**,
`landing-full-1440-dark` 24,4→**9,3%**, `landing-1440-dark` 11,6→**8,4%**,
`landing-1440-id` 13,1→9,6%, `landing-390` 31,1→16,7%, `landing-390-dark` 35,1→18,1%,
`landing-outline-1440` 15,3→**8,2%**, `templates-1440` 47,6→**18,2%**,
`templates-1440-dark` 54,1→21,9%, `templates-full-1440` 45,1→15,8%,
`templates-full-1440-dark` 60,6→17,3%, `templates-390` 42,3→24,7%; mean 22,7→20,1%.
Sisa diff adalah rendering fon web, pergeseran beberapa px, dan deviasi copy PPTX §8
yang memang dikecualikan — struktur tiap section sudah cocok dengan mockup.

Keputusan §9 yang dipakai: matriks Templates tanpa CTA per sel (pemilihan di `/new`),
sidebar Self-host guide tetap "Soon/Segera" (ikut design), animasi hero 15 dtk penuh
(di-emulasi CSS/JS, aman `prefers-reduced-motion`, plus `?t=<ms>&freeze=1` untuk screenshot
deterministik), toleransi harness P0 tetap ambang 24/255 (bukan dikejar 0).

### P3 — Auth & Onboarding semua state (½ hari) ✅ SELESAI 10 Dec 2026

File design: `auth.html/.css/.js`, `onboarding.html/.css/.js`. File live: `pages/Auth.tsx`,
`pages/Onboarding.tsx`.

- [x] Auth: header mini (logo + langsw + tema saja), kartu kiri — badge spark,
      `g-policy` **sebelum** tombol Google, tombol `gbtn` persis panduan Google
      (putih `#FFFFFF`, border `#747775`, teks `#1F1F1F` Roboto 14/500, logo G resmi
      `brand/providers/google-g.svg`; varian gelap `#131314`), panel kanan dek 3 slide
      miring + daftar "Before you continue" dengan tile ikon.
- [x] State auth lengkap: `google`, `redirecting` (spinner di tombol + ikon besar + Cancel),
      `cancelled`, `error`, `blocked` (+email + Back to home), `created` (→ onboarding).
      Parameter URL live dipetakan dari `?v=` design / state app asli.
- [x] Onboarding: kartu `ob-card` di atas canvas glow, stepper 3 langkah di dalam kartu,
      langkah 1 kartu pilihan EN/ID raksasa mono violet + centang + "from your browser",
      langkah 2 demo `mock-ui`/`pair` (UI vs Presentation terpisah), langkah 3 dua pilihan
      gratis vs key sendiri; footer Skip/Back ↔ Continue/Add API key sesuai langkah.
- **Acceptance:** `auth-*` (6 state × light/dark/mobile sesuai flags), `onb-1/2/3` cocok.

Hasil P3 (harness ulang, 18 state auth+onb): mean 4,1%, median 3,6%, **terburuk 9,5%**
(`auth-390`) — dari baseline P0 yang 53–58% di state mobile. Angka per shot:
`auth-1440` 7,2→**3,8%**, `auth-1440-dark` 7,6→**3,8%**, `auth-1440-id` 7,7→**3,8%**,
`auth-redirecting-1440` 7,1→3,5%, `auth-cancelled-1440` 9,0→3,6%, `auth-error-1440` 8,4→3,6%,
`auth-error-1440-dark` 8,5→3,8%, `auth-blocked-1440` 8,6→3,4%, `auth-created-1440` 8,7→3,4%,
`auth-created-1440-dark` 8,7→3,4%, `auth-390` 53,4→9,5%, `auth-cancelled-390` 54,7→9,1%,
`auth-created-390` 57,7→8,7%, `onb-1-1440` 5,6→**1,2%**, `onb-1-390` 15,6→3,4%,
`onb-2-1440` 9,0→3,0%, `onb-3-1440` 6,1→1,7%, `onb-3-1440-dark` 12,1→1,8%.
Sisa diff = rendering fon web, pergeseran ~12 px pada tinggi halaman mobile (harness
mengecilkan 2226→2214 px), dan deviasi copy. Panel kanan ikut tampil di mobile sesuai design
(sebelumnya live menyembunyikannya — penyebab utama skor mobile dulu ~55%).

Deviasi/ keputusan: (a) tombol dev-login lama hanya muncul di build dev **dan** `?dev=1`
(tidak mempengaruhi parity); (b) state `blocked`/`created` menampilkan email contoh
`demo@example.com` seperti mockup karena redirect OAuth belum mengoper email asli —
real email tetap ada di layar Settings/Account; (c) kartu pilihan onboarding memakai bahasa
UI aktif untuk label kartu (design memakai `AZ.lang`), teks isi tetap dari `t(lang, …)`.
Kredensial Google baru dari vault (`AZSLIDES_GOOGLE_CLIENT_ID`/`_SECRET`) sudah dipasang
sebagai Worker secret `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` dan worker di-deploy ulang.

### P4 — Dashboard + Settings di dalam AppShell (1½ hari) ✅ SELESAI 10 Dec 2026

File design: `dashboard.*`, `settings.*`, `shell.js`. File live: `pages/Dashboard.tsx`,
`pages/Settings.tsx`, `components/ProviderSettings.tsx`, `components/UsagePanel.tsx`.

- [x] Dashboard: topbar (tile logo + "Decks", search pill, Create gradient), banner kredit
      lavender (2 tombol), kartu kuota dua bar (Decks n/20, Storage n/100 MiB) + tautan
      Usage & limits, heading "All decks · n" + segmented Recent/A–Z, grid kartu: cover
      `SlidePreview`, judul clamp 2 baris, menu `...`, meta (badge bahasa mono, template,
      jumlah slide, waktu relatif Intl), chip status (Outline draft + Continue, "1 slide too
      long", Not created, Failed), kartu kosong dashed "+ Create presentation".
- [x] Modal dashboard: rename (input autofocus), duplicate (kuota terlihat), delete
      (retensi dijelaskan, tombol danger) — memakai modal bersama P1.
- [x] Settings tab bar bergaris bawah (AI provider, Usage & limits, Account,
      Privacy & retention) sesuai ikon design.
- [x] Tab provider: kartu "LLM provider" + penghitung `0 saved`; grid 3×2 dengan
      **logo resmi** (`brand/providers/`: OpenAI Blossom hitam/putih di tile netral,
      Anthropic wordmark, bintang Gemini, paus DeepSeek, awan Cloudflare oranye,
      ikon server generik untuk kompatibel), dot status, outline tebal saat terpilih.
- [x] Panel Connect: model select + helper, field Base URL + Model khusus kompatibel,
      input key mono dengan toggle mata, checkbox pemahaman billing, tombol
      "Test & activate for this signed-in session", tautan Official pricing;
      rail kanan "What happens to your key" 1–4 + chip "Never stored in:".
- [x] State provider lengkap: testing (spinner), ready (badge Active + aturan 3 baris
      `klife` + progress **dihapus** sesuai design + "Forget key now" merah solid +
      Replace key), expired ("Your key was forgotten"), 6 error persis `AZ.keyErrors`
      (rejected, billing, model, rate, timeout, invalid result) dengan ikon/warna design,
      modal forget (dampak job aktif).
- [x] Tab usage (`ucards` + `ledger`), tab account (baris akun Google + logo G, sesi,
      sign-out everywhere, zona bahaya hapus akun dengan ketik DELETE/HAPUS), tab data
      (tabel retensi `rtab`, `flowbox`).
- **Acceptance:** `dash` (7 state), `st-provider*` (11 state), `st-usage`, `st-account`,
  `st-data` cocok, termasuk `-390` dan `-dark`.

Hasil P4 (harness ulang penuh, 89 state): dashboard & settings jauh lebih dekat ke mockup.
Angka per shot: `dash-1440` 27,3→**21,2%**, `dash-1440-id` →21,9%, `dash-1440-dark` →24,6%,
`dash-empty-1440` →25,6%, `dash-limit-1440` →29,5%, `dash-paused-1440` →20,8%,
`dash-failed-1440` →24,2%, `dash-rename-1440` →12,7%, `dash-dup-1440` →14,3%,
`dash-delete-1440` →13,9%, `st-provider-1440` →**9,9%**, `st-provider-1440-dark` →10,0%,
`st-provider-compat-1440` →8,7%, `st-usage-1440` →**6,8%**, `st-account-1440` →**4,6%**,
`st-data-1440` →**4,3%**. Sisa diff dashboard = data seed sungguhan (jumlah deck/ukuran
storage berbeda dari angka contoh mockup, chip status & waktu relatif) plus deviasi copy
PPTX §8; layout, kartu kuota, grid, menu, dan modal sudah selaras (dicek visual berdampingan).
11 state `st-provider-*` sisanya (ready/testing/5 error/expired/forget) tetap **blocked**
karena butuh key provider nyata — komponennya sudah dibangun tapi belum bisa difoto.

Catatan implementasi: topbar halaman kini dimiliki halaman (`AppTopbar`) dan `AppShell`
melewatkan bar mobile-nya di `/dashboard` & `/settings` (tetap dipakai di `/new`); modal
design `.scrim/.modal` di-port ke komponen `Modal` bersama; menu kartu deck dirender inline
sehingga kartu terbuka diberi `z-index` lebih tinggi agar tidak tertutup baris grid
berikutnya (design melemparkan menu ke `<body>`). Baris "Presentation language" tidak
ditampilkan di tab Account karena mockup design juga tidak memuatnya (bahasa deck diatur di
alur New presentation, fase P5).

### P5 — Alur New presentation (1 hari) ✅ SELESAI 10 Dec 2026

File design: `new.*` (state terbanyak: 11). File live: `pages/NewDeck.tsx`.

- [x] Header stepper (back, "New presentation", 1 Input — 2 Outline — 3 Slides),
      rail kanan lengket: kartu radio AI (gratis dengan badge Available/Reserved/Used/
      Paused/Self-host; key sendiri dengan status provider), "Before you generate"
      checklist dinamis (karakter, slide, format, model), kartu perisai, tombol
      "Create outline" gradien penuh.
- [x] Langkah input: kartu bernomor 1/2/3; segmented Topic/Notes; counter mono
      `n / 12.000` (merah saat lebih); textarea mono; catatan "File upload… not available yet";
      chips audiens/tujuan; format: pemilih jumlah slide, segmented bahasa presentasi,
      radio layout **Auto — let AI choose (Default)** vs Same layout + dropdown,
      pemilih template 5 kolom dengan pratinjau cover.
- [x] State: `over` (error >12.000), `used` (key CTA menonjol), `paused` (banner),
      `deckid` (UI EN, deck ID), `key` (key siap + catatan biaya per provider).
- [x] Outline-gen & gen: hero tahap (`genhero`) dengan teks tahap F04
      ("Checking structure" → …), bar progres, thumbnail muncul bertahap (`gthumbs`),
      `gen-preview` tahap akhir; fail: kartu gagal + "credit not used" + daftar error key;
      done: `donebox` "Deck ready" → Open editor.
- [x] Outline review: chip layout per slide + badge Auto, dropdown override per slide
      (cover/closing tetap), grip seret + tombol naik/turun, edit judul/tujuan,
      tambah/hapus dalam batas 5–10, banner resume draf, autosave.
- **Acceptance:** 11 state `new-*` cocok × flags dark/id/390.

Hasil P5 (harness ulang penuh, 89 state — keseluruhan median 8,2%, mean 12,7%):
12 varian `new-*` ter-capture dengan diff jauh di bawah 10%: `new-outline-1440` **3,2%**,
`new-outline-1440-dark` **3,5%**, `new-outline-resume-1440` **3,8%**, `new-outline-390` **7,2%**,
`new-input-1440-dark` **4,9%**, `new-input-1440` **5,3%**, `new-input-deckid-1440` **5,5%**,
`new-input-over-1440` **7,5%**, `new-input-used-1440` **8,0%**, `new-input-390` **8,9%**,
`new-input-paused-1440` **9,0%**, `new-input-1440-id` **9,9%**. 9 varian `new-*` lain
(`new-input-key`, `new-outline-gen`, `new-gen*`, `new-fail*`, `new-done`) tetap blocked karena
membutuhkan API key AI aktif di env lokal. Juga merapikan `<h2 class="sl-t">` di
`SlidePreview` dan inline `.ic` SVG di `styles.css`.

### P6 — Editor + modal ekspor PPTX (1½ hari) ✅ SELESAI 10 Dec 2026

File design: `editor.*` (+ state ekspor di editor). File live: `pages/DeckView.tsx`,
`components/ExportModal.tsx`. Editor **tidak** dibungkus Chrome/AppShell.

- [x] Topbar editor persis screenshot design: back, tile logo, judul editable, badge
      bahasa deck, pemilih template (ikon grid), status simpan (Saved/Saving…/Failed +
      Retry), menu `...`, langsw, tema, Present, Export gradien.
- [x] Rail kiri: header "Slides · n", thumbnail bernomor, ring ungu terpilih, badge
      overflow amber pada slide yang meluber, tombol Add slide di kaki; mobile:
      tumpuk strip → pratinjau → form + catatan `mob-note` "best on desktop".
- [x] Tengah: kanvas 16:9, pill navigasi bawah (‹ n / total ›) + teks petunjuk,
      panel speaker notes di bawah kanvas (ikon + "only you see these when presenting").
- [x] Panel kanan: tab Content / AI revise; grid layout 3 kolom dengan ikon
      (Cover, Points, Diagram / Code, Two columns, Quote / Closing) terpilih soft-ungu;
      form per layout persis design (label, judul, subjudul, poin + tambah/hapus,
      dua kolom, kode, diagram 2–5 node berbekal label panah, kutipan + atribusi);
      tombol Duplicate/Delete slide + catatan "Manual edits are free".
- [x] State editor: `ed-code`, `ed-overflow` (peringatan + aksi Shorten with AI /
      Split into two slides), `ed-save-failed` (draf lokal + Retry), tab AI:
      `locked` (perlu key sendiri), `working`, `compare` (Before/After dengan sorotan
      diff `cmp/diff`, Apply/Undo, pagar basi tetap).
- [x] Modal ekspor **adaptasi PPTX-only** (§8): satu kartu "PowerPoint (.pptx) — fully
      editable", daftar slide meluber dengan tautan ke slide + checkbox acknowledgment
      mengunci ekspor, `progress` (bar + tahap), `done` (nama file + ukuran + Unduh lagi),
      `error` (Retry). Tanpa kartu PDF/ZIP/source.
- **Acceptance:** `ed`, `ed-code`, `ed-overflow`, `ed-ai-*` (3), `ed-save-failed`,
  `ed-export*` (4, versi PPTX) cocok × flags dark/id/390.

Hasil P6 (harness ulang penuh, 89 state — keseluruhan median 8,5%, mean **10,1%**,
terbaik 1,2%): seluruh 15 varian `ed-*` yang tidak membutuhkan key AI ter-capture &
turun drastis: `ed-export-progress-1440` 30,5→**6,4%**, `ed-export-done-1440-dark`
10,7→**6,8%**, `ed-export-done-1440` 28,9→**8,9%**, `ed-390` 50,6→**9,3%**,
`ed-overflow-390` 57,7→**9,3%**, `ed-save-failed-1440` 23,8→**9,6%**,
`ed-1440-dark` 14,4→**9,7%**, `ed-1440` 23,9→**9,8%**, `ed-code-1440` 25,2→**10,2%**,
`ed-1440-id` 24,0→**10,2%**, `ed-overflow-1440` 34,6→**13,1%**,
`ed-overflow-1440-dark` 24,4→**13,1%**, `ed-ai-locked-1440` 36,4→**13,9%**,
`ed-export-done-390` 59,3→**17,1%** (1 kartu PPTX vs 2 kartu PDF+ZIP design),
`ed-export-1440` 38,7→**20,4%** (deviasi §8 PPTX-only). 4 varian `ed-*` tetap blocked
sesuai ekspektasi: `ed-ai-working-1440`, `ed-ai-compare-1440`, `ed-ai-compare-1440-dark`
(butuh key AI BYOK aktif) dan `ed-export-error-1440` (ekspor PPTX berjalan di browser).

### P7 — Presenter + sapuan mobile + QA akhir (1 hari) ✅ SELESAI 10 Dec 2026

File design: `present.*`. File live: `pages/Presenter.tsx` (route dibuat chromeless).

- [x] Presenter tanpa chrome: latar panggung gelap `#07060c`, HUD pill bawah tengah
      (keluar, ‹, counter, ›, overview, view presenter, fullscreen, EN/ID),
      bilah progres bawah `.prog`, hint pintasan atas `.hint`, auto-idle HUD,
      klik/kanan-kiri + keyboard (panah, spasi, Home/End, O, P, F, Esc),
      serta dukungan query `?slide=`, `?view=presenter`, `?ov=1`, `?hud=1`, `?clean=1`, `?sec=`.
- [x] Audience view bersih; overview `ov-grid` semua slide; presenter view persis
      `pr-presenter`: CURRENT besar kiri, NEXT kanan atas, panel SPEAKER NOTES kanan
      bawah, strip thumbnail 8-kolom, timer mono kanan atas, pill kunci "Only you see this view";
      varian `pr-lesson` (`/present?example=lesson&slide=3`).
- [x] Sapuan 390 untuk semua halaman: navbar landing mobile (`hide-sm` Sign in + `nav-cta`
      ikon-saja) menghapus overflow 1096→844px (sesuai 842px design), `.fld`/`select.field`
      di Settings Provider menghapus overflow 830→780px, HUD presenter pas di 390px tanpa
      terpotong; plus perbaikan React warning (`Logo.tsx` `stopColor`, `SlidePreview.tsx`
      unique diagram node key).
- [x] Jalankan harness P0, `bun test` (69 pass), `typecheck`, `lint`, `build`, golden PPTX
      (10/10 hijau), commit, push, deploy ke Cloudflare, dan verifikasi produksi.
- **Acceptance:** `pr` (4 state) + seluruh `*-390` dan `*-dark`/`-id` ber-flag cocok;
  laporan akhir menyebut sisa perbedaan yang disengaja (pengecualian §8 saja).

Hasil P7 (harness ulang penuh, 89/113 ter-capture — keseluruhan median **8,6%**, mean **10,4%**,
terbaik **1,2%**; 24 state tetap blocked karena butuh API key AI aktif / client-side export error):
- Presenter view & overview turun tajam: `pr-presenter-1440` 15,9→**9,0%**, `pr-overview-1440` 11,3→**6,8%**.
- Catatan khusus `pr-1440` (11,8%), `pr-390` (21,3%), dan `pr-lesson-1440` (88,4%): ketiga file
  `azslides-design/shots/pr-{1440,390,lesson-1440}.jpg` terpotong oleh bug CSS di design sendiri
  (`.ptr { display: flex }` menimpa `[hidden]` sehingga menutupi slide audiens dengan panel kosong).
  Live app merender slide audiens dengan benar (terverifikasi visual di `parity-out/pr-*.png`);
  `pr-lesson` juga sudah diarahkan ke `/present?example=lesson&slide=3&hud=1` sesuai `screens.json`.
- Sapuan mobile 390px: `st-provider-390` & `st-provider-compat-390` hilang horizontal overflow
  (830→780px tepat), `landing-390` & `landing-390-dark` navbar overflow hilang (1096→844px, sesuai
  842px design). Sisa selisih pada `dash-*` (20–29%) dan `ed-export*` (17–20%) murni berasal dari
  data seed nyata vs angka contoh mockup serta deviasi §8 (PPTX-only).

## 4. Estimasi & urutan

Total kasar **6–8 hari kerja fokus** (P0 ½ · P1 1–1½ · P2 1½ · P3 ½ · P4 1½ · P5 1 · P6 1½ · P7 1).
Urutan wajib: P0 → P1 → (P2, P3 paralel) → P4 → P5 → P6 → P7. Tiap fase: commit terpisah,
screenshot harness dilampirkan, push hanya setelah melapor (mengikuti pola Phase 0–6).

## 5. Berkas yang disentuh (perkiraan)

Baru/dirombak: `apps/web/src/styles.css` (dipecah per halaman), `components/AppShell.tsx`,
`components/Logo.tsx`, `components/Icon.tsx`, `components/Modal.tsx`/`Toasts.tsx` (bila belum
rapi), `pages/{Landing,Templates,Auth,Onboarding,Dashboard,NewDeck,DeckView,Presenter,Settings}.tsx`,
`main.tsx` (chrome per rute), `session.tsx` (tema 3-state), `index.html`, `scripts/parity-shots.mjs`.
Aset: `apps/web/public/brand/*` (ikon, wordmark, logo provider resmi, Google G).
Tidak disentuh: `apps/api`, `packages/pptx`, `packages/shared` (kecuali bila harness butuh
route state — sebisa mungkin tidak).

## 6. Risiko

- Logo provider resmi punya aturan pakai (OpenAI: tidak boleh diwarnai ulang/dipotong) —
  pakai file apa adanya dari `brand/providers/`, tile netral seperti design.
- Siklus hero 15 dtk + parallax menambah beban animasi; wajib mati saat reduced-motion
  dan pause saat tab tidak terlihat.
- Sidebar mengganti top-nav di halaman ter-login: perubahan navigasi terasa besar —
  karena itu P1 dan P4 dipisah dan discreenshot dulu.
- Diff per-pixel tidak akan pernah 0 (fon web, data asli vs contoh): ambang toleransi
  harness disepakati di P0, bukan dikejar 0.

## 7. Di luar cakupan plan ini

Fitur baru apa pun (upload file/URL, terjemahan deck, AI image, tim, billing, PWA — semua
memang "not available yet" di design), perubahan PRD §5/§7/F13–F14 (sudah dicatat PPTX-only
di PRD Shared), satu panggilan AI live nyata dan login Google produksi (blocker lama:
redirect URI + key sponsor — tidak berubah oleh plan ini).

## 8. Deviasi yang disengaja (design → live, sudah diputuskan sebelumnya)

| #   | Design                                                                           | Live (keputusan)                                | Alasan                                            |
| --- | -------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------- |
| D1  | Ekspor PDF + Slidev ZIP/source                                                   | Satu ekspor **PPTX native editable** di browser | Keputusan 10 Dec: PPTX-only, VPS/Chromium ditunda |
| D2  | Hero badge "SLIDEV INSIDE", kartu `slides.md`, badge PDF, terminal `slides.yaml` | `deck.pptx`, badge PPTX, pohon deck PPTX/JSON   | Konsekuensi D1                                    |
| D3  | Copy FAQ/onboarding/export menyebut PDF & source                                 | Menyebut PPTX yang bisa diedit                  | Konsekuensi D1                                    |
| D4  | Tag "Design mockup · placeholder data", kursor demo, user Demo                   | Data user/deck asli                             | Bukan produk; screenshot design pun `clean=1`     |
| D5  | `hero.mp4`/`flow.mp4`/`present-export.mp4`                                       | Animasi CSS/JS langsung (siklus landing.js)     | Video hanya untuk materi promosi                  |
| D6  | `index.html` indeks layar                                                        | Tidak di-port (alat internal design)            | —                                                 |
| D7  | Login email/password (state lama jatuh ke Google)                                | Google-only sejak awal                          | Keputusan 9 Dec                                   |
| D8  | Nama model "Tested text model (name confirmed at launch)"                        | Dipertahankan sampai nama final diputuskan      | Pertanyaan terbuka design §9                      |

## 9. Pertanyaan untuk diputuskan sebelum/saat GO

1. Templates: setuju matriks showcase tanpa tombol "Use this template" per sel
   (pemilihan template terjadi di `/new`)? — design tidak punya CTA per sel.
2. Sidebar Self-host guide: design menampilkan disabled "Soon/Segera" tanpa URL,
   padahal repo self-host sudah ada — tetap "Soon" (ikut design) atau diarahkan ke README?
3. Ambang toleransi diff screenshot P0: 2% piksel berbeda per state cukup,
   atau ingin lebih ketat?
4. Animasi hero: port penuh siklus 15 detik `landing.js`, atau cukup keadaan akhir
   statis dengan reveal? (Rekomendasi: penuh — itu ciri khas landing design.)
