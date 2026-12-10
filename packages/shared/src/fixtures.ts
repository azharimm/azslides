import type { DeckDocument } from "./index.ts";

// Sample decks from the design mockups (azslides-design/src/slides.js).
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

export const SAMPLE_DECK_EN: DeckDocument = {
  title: "Web Authentication Basics",
  dlang: "en",
  template: "minimal",
  layoutMode: "manual",
  slides: [
    {
      ly: "cover",
      kick: "Community session · 15 min",
      t: "Web Authentication Basics",
      sub: "From the login form to a safe session.",
      notes: "Quick intro. Ask who has built a login form from scratch.",
    },
    {
      ly: "bullets",
      kick: "Concepts",
      t: "Authentication vs authorization",
      items: [
        "Authentication: confirming who the user is.",
        "Authorization: deciding what they may do.",
        "Teams mix the two up all the time.",
      ],
      notes: "Use the building badge analogy.",
    },
    {
      ly: "diagram",
      kick: "Flow",
      t: "A simple login flow",
      nodes: ["Browser", "Server", "Session store"],
      edges: ["send credentials", "create session"],
      cap: "The server returns a session cookie to the browser.",
      notes: "Point at each box slowly.",
    },
    {
      ly: "code",
      kick: "Practice",
      t: "Never store raw passwords",
      code: "// store a hash, not the password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })\n\n// on login\nconst ok = await verifyPassword(input.password, user.passwordHash)\nif (!ok) throw new AuthError('invalid_credentials')",
      notes: "The hash helper is illustrative.",
    },
    {
      ly: "two",
      kick: "Compare",
      t: "Sessions vs tokens",
      cols: [
        {
          h: "Sessions",
          items: ["State lives on the server", "Easy to revoke", "Needs shared storage"],
        },
        {
          h: "Tokens",
          items: ["Carried by the client", "Good fit for APIs", "Revocation needs a plan"],
        },
      ],
      notes: "Neither always wins.",
    },
    {
      ly: "bullets",
      kick: "Watch out",
      t: "Common mistakes",
      items: [
        "Storing passwords without a hash.",
        "Session cookies missing HttpOnly and Secure.",
        "Logout that only clears the browser cookie.",
      ],
      notes: "Keep the top three.",
    },
    {
      ly: "quote",
      kick: "Checklist",
      t: "Before you ship",
      quote:
        "Slow hashes, limited login attempts, and expiring reset tokens: three things to check before you ship.",
      notes: "Ask everyone to check their own project this week.",
    },
    {
      ly: "end",
      kick: "Thank you",
      t: "Questions?",
      sub: "Code samples on these slides are illustrative only.",
      notes: "Have one warm-up question ready.",
    },
  ],
};
