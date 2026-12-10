import type { DeckDocument } from "@azslides/shared";

// Fixture copied from the design mockups (azslides-design/src/slides.js, AUTH.id).
// Placeholder training content only — never real user data.
export const SAMPLE_DECK_ID: DeckDocument = {
  title: "Dasar Autentikasi Web",
  dlang: "id",
  template: "minimal",
  layoutMode: "manual",
  slides: [
    {
      ly: "cover",
      kick: "Sesi komunitas · 15 menit",
      t: "Dasar Autentikasi Web",
      sub: "Dari form login sampai sesi yang aman.",
      notes: "Perkenalan singkat. Tanyakan siapa yang pernah membuat form login sendiri.",
    },
    {
      ly: "bullets",
      kick: "Konsep",
      t: "Autentikasi vs otorisasi",
      items: [
        "Autentikasi: memastikan siapa penggunanya.",
        "Otorisasi: menentukan apa yang boleh dilakukan.",
        "Keduanya sering tertukar saat diskusi tim.",
      ],
      notes: "Pakai analogi kartu akses gedung.",
    },
    {
      ly: "diagram",
      kick: "Alur",
      t: "Alur login sederhana",
      nodes: ["Browser", "Server", "Penyimpanan sesi"],
      edges: ["kirim kredensial", "buat sesi"],
      cap: "Server mengembalikan cookie sesi ke browser.",
      notes: "Tunjuk tiap kotak pelan-pelan.",
    },
    {
      ly: "code",
      kick: "Praktik",
      t: "Jangan simpan password mentah",
      code: "// simpan hash, bukan password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })\n\n// saat login\nconst ok = await verifyPassword(input.password, user.passwordHash)\nif (!ok) throw new AuthError('invalid_credentials')",
      notes: "Tekankan: fungsi hash di sini contoh.",
    },
    {
      ly: "two",
      kick: "Perbandingan",
      t: "Sesi vs token",
      cols: [
        {
          h: "Sesi",
          items: ["Data disimpan di server", "Mudah dicabut", "Butuh penyimpanan bersama"],
        },
        {
          h: "Token",
          items: ["Dibawa oleh klien", "Cocok untuk API", "Pencabutan butuh strategi"],
        },
      ],
      notes: "Pilih sesuai kebutuhan aplikasi.",
    },
    {
      ly: "bullets",
      kick: "Hati-hati",
      t: "Kesalahan umum",
      items: [
        "Menyimpan password tanpa hash.",
        "Cookie sesi tanpa atribut HttpOnly dan Secure.",
        "Logout yang hanya menghapus cookie di browser.",
      ],
      notes: "Contoh slide padat versi fixture.",
    },
    {
      ly: "quote",
      kick: "Checklist",
      t: "Sebelum rilis",
      quote:
        "Hash yang lambat, batas percobaan login, dan reset password yang kedaluwarsa: tiga hal sebelum rilis.",
      notes: "Ajak peserta mengecek proyek masing-masing.",
    },
    {
      ly: "end",
      kick: "Terima kasih",
      t: "Tanya jawab",
      sub: "Contoh kode di slide ini hanya ilustrasi.",
      notes: "Siapkan satu pertanyaan pancingan.",
    },
  ],
};
