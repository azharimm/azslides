# AzSlides QA Phase 6 (hardening, self-host, beta)

Tanggal: 2026-12-10. Status: siap tag `v0.1.0-beta` dengan catatan belum tercek di bawah.

## Yang dikerjakan Phase 6

1. **Cron cleanup** (`apps/api/src/cleanup.ts`, Workers Cron harian 03:00 UTC,
   migrasi `0005_cleanup_indexes.sql`): job gagal/cancelled >24 jam, deck
   terhapus-lembut >24 jam, metadata diagnostik (idempotency ops + baris pagu
   harian lama) >7 hari, sesi revoked/kedaluwarsa >7 hari. PPTX tidak disimpan
   server, jadi tidak ada artefak ekspor yang dibersihkan.
2. **Mode self-host** (`SELF_HOST=true`, F17): sponsor gratis dimatikan total
   (BYOK saja), registrasi publik ditutup (akun pertama = pemilik, akun Google
   berikutnya diblokir), dev-login lokal selalu masuk sebagai satu akun pemilik
   `owner@selfhost.local`, UI menyembunyikan opsi gratis (`/meta` + `/ai/usage`).
   Stack Docker ringan tanpa Chromium: `apps/api` (Bun + SQLite persisten via
   `SQLITE_PATH`, migrasi D1 yang sama dijalankan otomatis) + `apps/web`
   (build statis, disajikan `serve.ts` dengan proxy API).
3. **Header keamanan** di API dan web server: `nosniff`, `Referrer-Policy:
   no-referrer`, `X-Frame-Options: DENY`, `Cache-Control: no-store` (API).
4. **Audit keamanan** (suite `apps/api/test/phase6.test.ts`, 14 tes baru):
   - IDOR F01: user B mendapat 404 untuk baca/patch/duplicate/delete deck A,
     buat job, baca/cancel/retry job A, apply-revision; tanpa login 401.
   - Injeksi/XSS F06: isi deck dengan markup `<script>` di prosa ditolak schema;
     teks script di slide kode tetap teks inert ter-escape (`&lt;script&gt;`) di
     XML PPTX; input user dibungkus penanda `<<<USER_DATA>>>` dengan instruksi
     eksplisit mengabaikan perintah di dalamnya.
   - Kebocoran key F11: secret BYOK tidak muncul di response API, KV mentah
     (ciphertext AES-GCM), JSON deck/job, maupun bytes PPTX hasil ekspor;
     body error provider yang memuat secret tidak diteruskan ke klien.
   - Self-host F17: `code: self_host` (409) untuk sumber gratis, BYOK tetap
     jalan, satu akun pemilik, Google kedua diblokir (`state=blocked`).
   - Retensi cron: baris lama terhapus, baris segar dan job `done` lama utuh.
   - i18n: kunci EN/ID identik termasuk copy self-host (matriks 4 kombinasi
     UI x bahasa deck ditopang tes paritas `i18n.test.ts` dari Phase 1).
5. **Benchmark** (`docs/BENCHMARK.md`, `bun run bench`): deck maksimum 10 slide
   untuk 5 template dibangun median 8-19 ms, ukuran 227-268 KiB.

## Matriks acceptance (ringkas)

| Area                              | Bukti                                                                                      | Status                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| F01 isolasi user (deck/JSON/sesi) | tes IDOR Phase 4/5 + Phase 6                                                               | Lulus (mock/store)                                                               |
| F05 ledger atomik + pagu          | tes konkurensi Phase 3                                                                     | Lulus (mock/store)                                                               |
| F06 schema + injeksi prompt       | tes Phase 2/3 + Phase 6                                                                    | Lulus                                                                            |
| F07 overflow + split              | Phase 2/5                                                                                  | Lulus (logika), klik manual browser belum                                        |
| F11 BYOK terenkripsi, 0 bocor     | tes Phase 3 + audit PPTX Phase 6                                                           | Lulus                                                                            |
| F13-PPTX editable 5x7             | golden 10 file Phase 2, ulang Phase 5                                                      | Lulus struktural                                                                 |
| F13b fidelity visual              | golden struktural; buka manual di PowerPoint/Slides/LibreOffice + screenshot per kombinasi | **Belum tercek visual**                                                          |
| F14' ekspor tanpa server          | build browser lazy-load Phase 2/5; klik unduh browser asli                                 | **Belum tercek klik manual**                                                     |
| F15 dashboard + kuota             | Phase 4                                                                                    | Lulus (mock/store)                                                               |
| F16 autosave draf lokal           | Phase 5                                                                                    | Lulus (logika)                                                                   |
| F17 self-host                     | Phase 6 (tes + SQLite lokal)                                                               | Lulus lokal; build Docker penuh belum dijalankan di mesin ini (tidak ada Docker) |
| F10 i18n EN/ID                    | `i18n.test.ts` paritas kunci                                                               | Lulus                                                                            |

## Belum tercek sebelum beta publik (jujur)

- **Generasi/revisi AI live yang sukses**: belum ada API key valid di
  environment ini (`TOKEN_HARBOR_API_KEY`/`FREE_*` kosong). Semua jalur sukses
  terbukti dengan provider tiruan. Satu panggilan nyata wajib sebelum beta.
- **Login Google asli**: kredensial ada, redirect URI localhost/production
  masih perlu ditambahkan di Google Cloud Console.
- **D1/Queue/KV produksi Cloudflare**: ID masih placeholder; migrasi dan
  consumer teruji lokal via SQLite/store, bukan binding produksi.
- **Klik manual browser** alur penuh (login -> buat deck -> editor ->
  presenter -> unduh PPTX) dan inspeksi visual PPTX di PowerPoint/Google
  Slides/LibreOffice.
- **Build Docker**: tidak ada Docker di mesin pengembangan ini; `docker-compose`
  ditinjau manual dan jalur SQLite lokalnya di-smoke-test tanpa Docker.
- Waktu/biaya AI live untuk menetapkan ulang pagu harian (tetap 200/hari).
