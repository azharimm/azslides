# AzSlides Benchmark (Phase 6)

Tanggal ukur: 2026-12-10 · Mesin: linux/arm64 · Runtime: Bun 1.4.5
Metode: deck maksimum yang didukung schema (10 slide, kode 24 baris x2, diagram 5 node,
poin panjang), dibangun 5x per template dengan `deckToPptxBytes`, dilaporkan median.
Ulangi kapan saja dengan `bun run bench` (script `packages/pptx/scripts/benchmark.ts`).

| Template  | Median waktu bangun (ms) | Ukuran file (KiB) |
| --------- | -----------------------: | ----------------: |
| minimal   |                       11 |               238 |
| technical |                       12 |               229 |
| editorial |                       12 |               233 |
| lesson    |                       10 |               269 |
| pitch     |                        7 |               228 |

Terberat: **12 ms**, terbesar: **269 KiB**.

## Bacaan hasil

- Semua template jauh di bawah batas wajar 1 MB untuk deck teks/kode/diagram;
  ukuran terbesar datang dari gambar background Pitch/Technical (lihat Phase 2).
- Waktu bangun PPTX lokal (Bun) adalah orde puluhan milidetik; di browser angka
  pastinya bergantung perangkat pengguna, tetapi jalurnya sama persis
  (lazy `pptxgenjs` dari data yang sama) dan tidak menyentuh server/AI.
- **Waktu/biaya AI per job belum terukur live**: belum ada API key valid di
  environment pengembangan (sponsor `TOKEN_HARBOR_API_KEY` /`FREE_*` kosong),
  jadi pagu harian gratis tetap default **200 unit/hari** (`DAILY_FREE_CAP_UNITS`)
  sampai satu panggilan nyata pertama dijalankan. Tetapkan ulang pagu dari
  biaya nyata saat key sponsor tersedia, sebelum beta publik.
