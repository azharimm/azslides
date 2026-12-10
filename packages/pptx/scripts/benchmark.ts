// Phase 6 benchmark: build the heaviest supported deck (10 slides, code +
// diagram heavy) for every template and report median build time + size.
// Run: bun run bench   (updates docs/BENCHMARK.md)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DeckDocument, TemplateId } from "@azslides/shared";
import { deckToPptxBytes } from "../src/index.ts";

const code24 = Array.from(
  { length: 24 },
  (_, i) => `const step${i} = evaluate(input${i}); // baris ${i + 1}`,
).join("\n");
const longBullets = [
  "Poin lengkap pertama dengan penjelasan yang cukup panjang untuk menguji batas tampilan",
  "Poin kedua yang juga panjang agar slide terlihat padat seperti deck pengguna nyata",
  "Poin ketiga dengan detail tambahan termasuk angka dan istilah teknis yang relevan",
  "Poin keempat sebagai penutup daftar dengan kalimat yang tidak terlalu pendek",
];

function maxDeck(template: TemplateId): DeckDocument {
  return {
    title: "Benchmark Deck Maksimum Phase 6",
    dlang: "id",
    template,
    layoutMode: "auto",
    slides: [
      {
        ly: "cover",
        t: "Benchmark Deck Maksimum",
        sub: "10 slide, kode + diagram, semua template",
        notes: "Slide pembuka benchmark.",
      },
      { ly: "bullets", t: "Poin Padat", items: longBullets, notes: "Catatan slide poin." },
      {
        ly: "two",
        t: "Dua Kolom",
        cols: [
          { h: "Kiri", items: longBullets.slice(0, 2) },
          { h: "Kanan", items: longBullets.slice(2) },
        ],
      },
      {
        ly: "code",
        t: "Kode 24 Baris",
        code: code24,
        notes: "Kode maksimum yang diizinkan schema.",
      },
      {
        ly: "diagram",
        t: "Diagram Lima Node",
        nodes: ["Input", "Validasi", "Proses", "Hasil", "Kirim"],
        edges: ["ke", "lalu", "lalu", "jadi"],
      },
      {
        ly: "quote",
        t: "Kutipan",
        quote: "Kutipan panjang untuk menguji batas layout kutipan pada template ini.",
        by: "Sumber benchmark",
      },
      { ly: "bullets", t: "Poin Lanjutan", items: longBullets },
      { ly: "code", t: "Kode Kedua", code: code24 },
      { ly: "diagram", t: "Diagram Kedua", nodes: ["Satu", "Dua"], edges: ["menjadi"] },
      { ly: "end", t: "Selesai", sub: "Terima kasih" },
    ],
  };
}

const templates: TemplateId[] = ["minimal", "technical", "editorial", "lesson", "pitch"];
const rows: Array<{ template: string; medianMs: number; sizeKb: number; runs: number }> = [];

for (const template of templates) {
  const deck = maxDeck(template);
  await deckToPptxBytes(deck); // warm-up (module/assets)
  const times: number[] = [];
  let size = 0;
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const bytes = await deckToPptxBytes(deck);
    times.push(performance.now() - start);
    size = bytes.length;
  }
  times.sort((a, b) => a - b);
  rows.push({
    template,
    medianMs: Math.round(times[2] ?? 0),
    sizeKb: Math.round(size / 1024),
    runs: 5,
  });
  console.log(
    `${template}: median ${rows[rows.length - 1]?.medianMs}ms, ${rows[rows.length - 1]?.sizeKb} KiB`,
  );
}

const maxMs = Math.max(...rows.map((r) => r.medianMs));
const maxKb = Math.max(...rows.map((r) => r.sizeKb));
const date = new Date().toISOString().slice(0, 10);
const md = `# AzSlides Benchmark (Phase 6)

Tanggal ukur: ${date} · Mesin: ${process.platform}/${process.arch} · Runtime: Bun ${Bun.version}
Metode: deck maksimum yang didukung schema (10 slide, kode 24 baris x2, diagram 5 node,
poin panjang), dibangun 5x per template dengan \`deckToPptxBytes\`, dilaporkan median.
Ulangi kapan saja dengan \`bun run bench\` (script \`packages/pptx/scripts/benchmark.ts\`).

| Template | Median waktu bangun (ms) | Ukuran file (KiB) |
|---|---:|---:|
${rows.map((r) => `| ${r.template} | ${r.medianMs} | ${r.sizeKb} |`).join("\n")}

Terberat: **${maxMs} ms**, terbesar: **${maxKb} KiB**.

## Bacaan hasil

- Semua template jauh di bawah batas wajar 1 MB untuk deck teks/kode/diagram;
  ukuran terbesar datang dari gambar background Pitch/Technical (lihat Phase 2).
- Waktu bangun PPTX lokal (Bun) adalah orde puluhan milidetik; di browser angka
  pastinya bergantung perangkat pengguna, tetapi jalurnya sama persis
  (lazy \`pptxgenjs\` dari data yang sama) dan tidak menyentuh server/AI.
- **Waktu/biaya AI per job belum terukur live**: belum ada API key valid di
  environment pengembangan (sponsor \`TOKEN_HARBOR_API_KEY\` /\`FREE_*\` kosong),
  jadi pagu harian gratis tetap default **200 unit/hari** (\`DAILY_FREE_CAP_UNITS\`)
  sampai satu panggilan nyata pertama dijalankan. Tetapkan ulang pagu dari
  biaya nyata saat key sponsor tersedia, sebelum beta publik.
`;
mkdirSync(join(import.meta.dir, "../../../docs"), { recursive: true });
writeFileSync(join(import.meta.dir, "../../../docs/BENCHMARK.md"), md);
console.log("Wrote docs/BENCHMARK.md");
