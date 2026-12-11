import {
  CORE_TEMPLATES,
  type CoreTemplateId,
  type DeckTemplateChoice,
  TEMPLATES,
  type TemplateId,
} from "@azslides/shared";
import type { PreviewSlide } from "./components/SlidePreview.tsx";

export const TEMPLATE_NAMES: Record<TemplateId, { en: string; id: string; blurbKey: string }> = {
  minimal: { en: "Minimal", id: "Minimal", blurbKey: "minimal" },
  technical: { en: "Technical", id: "Technical", blurbKey: "technical" },
  editorial: { en: "Editorial", id: "Editorial", blurbKey: "editorial" },
  lesson: { en: "Lesson", id: "Kelas", blurbKey: "lesson" },
  pitch: { en: "Pitch", id: "Pitch", blurbKey: "pitch" },
  ocean: { en: "Ocean Slate", id: "Ocean Slate", blurbKey: "ocean" },
  forest: { en: "Forest Pine", id: "Forest Pine", blurbKey: "forest" },
  sunset: { en: "Sunset Warm", id: "Sunset Warm", blurbKey: "sunset" },
  paper: { en: "Warm Paper", id: "Kertas Hangat", blurbKey: "paper" },
  sage: { en: "Sage Academic", id: "Sage Akademik", blurbKey: "sage" },
  mono: { en: "Monochrome", id: "Monokrom", blurbKey: "mono" },
  cobalt: { en: "Cobalt SaaS", id: "Cobalt SaaS", blurbKey: "cobalt" },
  noir: { en: "Noir Gold", id: "Noir Emas", blurbKey: "noir" },
  berry: { en: "Berry Studio", id: "Berry Studio", blurbKey: "berry" },
  sand: { en: "Desert Sand", id: "Pasir Hangat", blurbKey: "sand" },
};

export const CORE_TEMPLATE_ORDER: CoreTemplateId[] = [...CORE_TEMPLATES];
export const TEMPLATE_ORDER: TemplateId[] = [...TEMPLATES];

export function templateDisplayName(template: DeckTemplateChoice, lang: "en" | "id"): string {
  if (template === "auto") return lang === "id" ? "Auto (AI)" : "Auto (AI)";
  if (template === "custom") return lang === "id" ? "Tema AI / Kustom" : "AI / Custom";
  return TEMPLATE_NAMES[template]?.[lang] ?? template;
}

/** One-line template taglines (design templates.js `desc`). */
export const TEMPLATE_DESC: Record<TemplateId, { en: string; id: string }> = {
  minimal: { en: "Clean, light, lots of space", id: "Bersih, terang, lega" },
  technical: { en: "Dark, code-first", id: "Gelap, fokus kode" },
  editorial: { en: "Bold, high-contrast print", id: "Tegas, kontras tinggi ala cetak" },
  lesson: { en: "Warm, numbered steps", id: "Hangat, langkah bernomor" },
  pitch: { en: "Modern gradient", id: "Gradien modern" },
  ocean: { en: "Deep navy with sky accents", id: "Navy gelap dengan aksen biru langit" },
  forest: { en: "Emerald dark, calm contrast", id: "Hijau gelap, kontras tenang" },
  sunset: { en: "Charcoal with warm coral", id: "Arang gelap dengan aksen koral hangat" },
  paper: { en: "Soft linen, terracotta ink", id: "Kertas linen lembut, aksen terakota" },
  sage: { en: "Soft botanical light theme", id: "Terang lembut bernuansa sage" },
  mono: { en: "Crisp slate & sharp edges", id: "Monokrom tajam dan rapi" },
  cobalt: { en: "Bright white & electric blue", id: "Putih bersih dan biru elektrik" },
  noir: { en: "Obsidian dark with gold", id: "Hitam obsidian dengan aksen emas" },
  berry: { en: "Soft rose & plum contrast", id: "Mawar lembut dan ungu plum" },
  sand: { en: "Warm neutral & bronze", id: "Netral hangat dan perunggu" },
};

/** Row labels for the template showcase matrix (design templates.js `ln`). */
export const LAYOUT_LABELS: Record<string, { en: string; id: string }> = {
  cover: { en: "Cover", id: "Cover" },
  bullets: { en: "Bullets", id: "Poin" },
  diagram: { en: "Diagram", id: "Diagram" },
  code: { en: "Code", id: "Kode" },
  two: { en: "Two columns", id: "Dua kolom" },
  quote: { en: "Quote", id: "Kutipan" },
  stats: { en: "Stats / KPI", id: "Angka / KPI" },
  timeline: { en: "Timeline", id: "Timeline" },
  table: { en: "Table", id: "Tabel" },
  cards: { en: "Cards", id: "Kartu" },
  callout: { en: "Callout", id: "Sorotan" },
  end: { en: "Closing", id: "Penutup" },
};

/** Static showcase slides (from the design mockup example decks). */
export const SHOWCASE: Record<CoreTemplateId, { cover: PreviewSlide; body: PreviewSlide }> = {
  minimal: {
    cover: {
      ly: "cover",
      kick: "Workshop · Beginners",
      t: "Git Branching, Gently",
      sub: "Make a branch, break nothing, merge with confidence.",
    },
    body: {
      ly: "bullets",
      kick: "Why branch?",
      t: "A safe place to try things",
      items: [
        "Your main line stays working.",
        "Each idea gets its own space.",
        "Throwing a branch away is cheap.",
      ],
    },
  },
  technical: {
    cover: {
      ly: "cover",
      kick: "Sesi komunitas · 15 menit",
      t: "Dasar Autentikasi Web",
      sub: "Dari form login sampai sesi yang aman.",
    },
    body: {
      ly: "code",
      kick: "Praktik",
      t: "Jangan simpan password mentah",
      code: "// simpan hash, bukan password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })",
    },
  },
  editorial: {
    cover: {
      ly: "cover",
      kick: "Community session · 15 min",
      t: "Web Authentication Basics",
      sub: "From the login form to a safe session.",
    },
    body: {
      ly: "quote",
      kick: "Checklist",
      t: "Before you ship",
      quote:
        "Slow hashes, limited login attempts, and expiring reset tokens: three things to check before you ship.",
    },
  },
  lesson: {
    cover: {
      ly: "cover",
      kick: "Lesson 4 · Intro to programming",
      t: "Recursion with a Stack of Plates",
      sub: "One small problem at a time, until we hit the base case.",
    },
    body: {
      ly: "diagram",
      kick: "Trace it",
      t: "What the call stack does",
      nodes: ["countDown(2)", "countDown(1)", "countDown(0)"],
      edges: ["calls", "calls"],
      cap: "Each call waits for the one it started.",
    },
  },
  pitch: {
    cover: {
      ly: "cover",
      kick: "Demo day",
      t: "Ship the deck people remember",
      sub: "Notes in, story out — then export a PPTX anyone can edit.",
    },
    body: {
      ly: "two",
      kick: "Compare",
      t: "Merge or rebase?",
      cols: [
        { h: "Merge", items: ["Keeps full history", "Adds a merge commit"] },
        { h: "Rebase", items: ["Linear history", "Rewrites your commits"] },
      ],
    },
  },
};

/* ---------------------------------------------------------------------------
 * Full sample decks from azslides-design/src/slides.js. These drive the landing
 * hero cycle, the interactive Examples stage, the language demo and the
 * Templates showcase matrix (all placeholder content, same as the mockup).
 * ------------------------------------------------------------------------- */

export const AUTH_ID_SLIDES: PreviewSlide[] = [
  {
    ly: "cover",
    kick: "Sesi komunitas · 15 menit",
    t: "Dasar Autentikasi Web",
    sub: "Dari form login sampai sesi yang aman.",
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
  },
  {
    ly: "diagram",
    kick: "Alur",
    t: "Alur login sederhana",
    nodes: ["Browser", "Server", "Penyimpanan sesi"],
    edges: ["kirim kredensial", "buat sesi"],
    cap: "Server mengembalikan cookie sesi ke browser.",
  },
  {
    ly: "code",
    kick: "Praktik",
    t: "Jangan simpan password mentah",
    code: "// simpan hash, bukan password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })\n\n// saat login\nconst ok = await verifyPassword(input.password, user.passwordHash)\nif (!ok) throw new AuthError('invalid_credentials')",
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
      { h: "Token", items: ["Dibawa oleh klien", "Cocok untuk API", "Pencabutan butuh strategi"] },
    ],
  },
  {
    ly: "bullets",
    kick: "Hati-hati",
    t: "Kesalahan umum",
    items: [
      "Menyimpan password tanpa hash atau dengan hash yang terlalu cepat dihitung.",
      "Pesan error yang memberi tahu apakah email terdaftar atau tidak.",
      "Cookie sesi tanpa atribut HttpOnly, Secure, dan SameSite yang sesuai.",
      "Tidak ada batas percobaan login sehingga tebakan otomatis tidak terbendung.",
      "Token reset password yang tidak kedaluwarsa dan bisa dipakai berkali-kali.",
      "Logout yang hanya menghapus cookie di browser tanpa mencabut sesi di server.",
      "Menaruh data sensitif di log saat debugging lalu lupa menghapusnya.",
    ],
    over: true,
  },
  {
    ly: "quote",
    kick: "Checklist",
    t: "Sebelum rilis",
    quote:
      "Hash yang lambat, batas percobaan login, dan reset password yang kedaluwarsa: tiga hal sebelum rilis.",
  },
  {
    ly: "end",
    kick: "Terima kasih",
    t: "Tanya jawab",
    sub: "Contoh kode di slide ini hanya ilustrasi.",
  },
];

export const AUTH_EN_SLIDES: PreviewSlide[] = [
  {
    ly: "cover",
    kick: "Community session · 15 min",
    t: "Web Authentication Basics",
    sub: "From the login form to a safe session.",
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
  },
  {
    ly: "diagram",
    kick: "Flow",
    t: "A simple login flow",
    nodes: ["Browser", "Server", "Session store"],
    edges: ["send credentials", "create session"],
    cap: "The server returns a session cookie to the browser.",
  },
  {
    ly: "code",
    kick: "Practice",
    t: "Never store raw passwords",
    code: "// store a hash, not the password\nconst hash = await hashPassword(input.password)\nawait users.update(userId, { passwordHash: hash })\n\n// on login\nconst ok = await verifyPassword(input.password, user.passwordHash)\nif (!ok) throw new AuthError('invalid_credentials')",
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
  },
  {
    ly: "bullets",
    kick: "Watch out",
    t: "Common mistakes",
    items: [
      "Storing passwords without a hash, or with a hash that is too fast to compute.",
      "Error messages that reveal whether an email is registered.",
      "Session cookies missing suitable HttpOnly, Secure and SameSite attributes.",
      "No limit on login attempts, so automated guessing is never slowed down.",
      "Password reset tokens that never expire and can be reused.",
      "Logout that only clears the browser cookie without revoking the server session.",
      "Leaving sensitive data in debug logs and forgetting to remove it.",
    ],
    over: true,
  },
  {
    ly: "quote",
    kick: "Checklist",
    t: "Before you ship",
    quote:
      "Slow hashes, limited login attempts, and expiring reset tokens: three things to check before you ship.",
  },
  {
    ly: "end",
    kick: "Thank you",
    t: "Questions?",
    sub: "Code samples on these slides are illustrative only.",
  },
];

/** Hero outline rows (design slides.js AZS.authOutline): [title, goal]. */
export const AUTH_OUTLINE: Record<"en" | "id", [string, string][]> = {
  id: [
    ["Dasar Autentikasi Web", "Membuka sesi dan menyebut apa yang akan dipelajari."],
    ["Autentikasi vs otorisasi", "Membedakan dua konsep yang sering tertukar."],
    ["Alur login sederhana", "Menunjukkan perjalanan kredensial sampai sesi dibuat."],
    ["Jangan simpan password mentah", "Contoh kode hash dan verifikasi."],
    ["Sesi vs token", "Membandingkan dua pendekatan secara netral."],
    ["Kesalahan umum", "Daftar jebakan yang perlu dihindari."],
    ["Sebelum rilis", "Checklist singkat untuk proyek peserta."],
    ["Tanya jawab", "Menutup sesi dan membuka diskusi."],
  ],
  en: [
    ["Web Authentication Basics", "Open the session and say what we will cover."],
    ["Authentication vs authorization", "Separate two concepts people mix up."],
    ["A simple login flow", "Follow credentials until a session exists."],
    ["Never store raw passwords", "Hashing and verification code example."],
    ["Sessions vs tokens", "Compare both approaches neutrally."],
    ["Common mistakes", "Pitfalls to avoid."],
    ["Before you ship", "A short checklist for attendees."],
    ["Questions?", "Close and open the floor."],
  ],
};

/** Interactive Examples stage decks (design slides.js AZS.EXAMPLES). */
export const EXAMPLES: Record<
  CoreTemplateId,
  { title: string; lang: "en" | "id"; slides: PreviewSlide[] }
> = {
  minimal: {
    title: "Git Branching, Gently",
    lang: "en",
    slides: [
      {
        ly: "cover",
        kick: "Workshop · Beginners",
        t: "Git Branching, Gently",
        sub: "Make a branch, break nothing, merge with confidence.",
      },
      {
        ly: "bullets",
        kick: "Why branch?",
        t: "A safe place to try things",
        items: [
          "Your main line stays working.",
          "Each idea gets its own space.",
          "Throwing a branch away is cheap.",
        ],
      },
      {
        ly: "diagram",
        kick: "Flow",
        t: "The everyday loop",
        nodes: ["main", "feature/login", "main"],
        edges: ["branch off", "merge back"],
        cap: "Small branches merge more easily.",
      },
      {
        ly: "code",
        kick: "Commands",
        t: "Three commands to start",
        code: "git switch -c feature/login\ngit add .\ngit commit -m 'Add login form'",
      },
      {
        ly: "two",
        kick: "Compare",
        t: "Merge or rebase?",
        cols: [
          { h: "Merge", items: ["Keeps full history", "Adds a merge commit"] },
          { h: "Rebase", items: ["Linear history", "Rewrites your commits"] },
        ],
      },
      {
        ly: "end",
        kick: "Your turn",
        t: "Make one branch today",
        sub: "Practice on a throwaway repo first.",
      },
    ],
  },
  technical: {
    title: "Dasar Autentikasi Web",
    lang: "id",
    slides: AUTH_ID_SLIDES.filter((s) => !s.over).slice(0, 6),
  },
  lesson: {
    title: "Recursion with a Stack of Plates",
    lang: "en",
    slides: [
      {
        ly: "cover",
        kick: "Lesson 4 · Intro to programming",
        t: "Recursion with a Stack of Plates",
        sub: "One small problem at a time, until we hit the base case.",
      },
      {
        ly: "bullets",
        kick: "The idea",
        t: "Solve a smaller version of the same problem",
        items: [
          "Take the top plate.",
          "Wash it.",
          "The rest of the stack is the same problem, just smaller.",
        ],
      },
      {
        ly: "code",
        kick: "In code",
        t: "Counting down",
        code: "function countDown(n) {\n  if (n === 0) return 'Done!'   // base case\n  return countDown(n - 1)        // smaller problem\n}",
      },
      {
        ly: "diagram",
        kick: "Trace it",
        t: "What the call stack does",
        nodes: ["countDown(2)", "countDown(1)", "countDown(0)"],
        edges: ["calls", "calls"],
        cap: "Each call waits for the one it started.",
      },
      {
        ly: "bullets",
        kick: "Check",
        t: "Questions for the class",
        items: [
          "What is the base case here?",
          "What happens if it is missing?",
          "Can you write it with a loop instead?",
        ],
      },
      {
        ly: "end",
        kick: "Homework",
        t: "Draw your own stack",
        sub: "Trace one recursive function on paper.",
      },
    ],
  },
  editorial: {
    title: "Web Authentication Basics",
    lang: "en",
    slides: AUTH_EN_SLIDES,
  },
  pitch: {
    title: "Dasar Autentikasi Web",
    lang: "id",
    slides: AUTH_ID_SLIDES,
  },
};

/** Hero studio deck: AUTH (Indonesian) rendered in the Technical template. */
export const HERO_DECK = AUTH_ID_SLIDES;
