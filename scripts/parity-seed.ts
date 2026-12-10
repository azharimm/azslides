// Parity harness seed (P0 of docs/DEV_PLAN_PARITY.md).
// Creates dev-login users in the local SQLite API DB and inserts deck fixtures
// that mirror the design mockups (azslides-design sample decks), so dashboard,
// editor, presenter and new-deck states can be screenshotted like the mockups.
// Run: SQLITE_PATH=/tmp/azparity.db bun scripts/parity-seed.ts
// Requires the local API (apps/api/src/dev.ts with SQLITE_PATH) to be up on
// API_BASE (default http://127.0.0.1:3000) for the dev-login user creation.
import { Database } from "bun:sqlite";
import { type DeckDocument, SAMPLE_DECK_EN, SAMPLE_DECK_ID } from "@azslides/shared";

const API = process.env.API_BASE ?? "http://127.0.0.1:3000";
const DB_PATH = process.env.SQLITE_PATH;
if (!DB_PATH) throw new Error("SQLITE_PATH is required (same DB the API dev server uses)");

const db = new Database(DB_PATH);
const now = new Date();
const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60000).toISOString();
const week = () => now.toISOString().slice(0, 10);

async function devLogin(email: string, name: string): Promise<string> {
  const res = await fetch(`${API}/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name }),
  });
  if (!res.ok) throw new Error(`dev-login ${email} failed: ${res.status}`);
  const body = (await res.json()) as { user: { id: string } };
  return body.user.id;
}

const clone = (d: DeckDocument, patch: Partial<DeckDocument>): DeckDocument =>
  JSON.parse(JSON.stringify({ ...d, ...patch })) as DeckDocument;

const overflowDeck = clone(SAMPLE_DECK_ID, { template: "technical" });
const overflowSlide = overflowDeck.slides[5];
if (overflowSlide?.ly !== "bullets") throw new Error("fixture slide 6 must be bullets");
overflowDeck.slides[5] = {
  ...overflowSlide,
  items: [
    "Menyimpan password tanpa hash dengan hash yang terlalu cepat dan mudah ditebak penyerang.",
    "Pesan error yang membocorkan apakah email terdaftar atau tidak ke penyerang.",
    "Cookie sesi tanpa atribut HttpOnly, Secure, dan SameSite=Lax pada respons login.",
    "Tidak ada batas percobaan login sehingga brute-force bisa berjalan semalaman penuh.",
    "Reset password yang tidak pernah kedaluwarsa dan bisa dipakai berulang kali kapan pun.",
    "Token reset password yang tidak pernah kedaluwarsa dan bisa dipakai berulang kali.",
    "Logout yang hanya menghapus cookie di browser tanpa mencabut sesi di server.",
  ],
};

const OUTLINE = {
  slides: [
    { t: "Dasar Autentikasi Web", purpose: "Membuka sesi dan menyebut apa yang akan dipelajari." },
    { t: "Autentikasi vs otorisasi", purpose: "Membedakan dua konsep yang sering tertukar." },
    { t: "Alur login sederhana", purpose: "Menunjukkan perjalanan kredensial sampai sesi dibuat." },
    { t: "Jangan simpan password mentah", purpose: "Contoh kode hash dan verifikasi." },
    { t: "Sesi vs token", purpose: "Membandingkan dua pendekatan secara netral." },
    { t: "Kesalahan umum", purpose: "Daftar jebakan yang perlu dihindari." },
    { t: "Sebelum rilis", purpose: "Checklist singkat untuk proyek peserta." },
    { t: "Tanya jawab", purpose: "Menutup sesi dan membuka diskusi." },
  ],
};

interface DeckSeed {
  id: string;
  title: string;
  lang: "en" | "id";
  template: string;
  status: "ready" | "draft_outline";
  content: DeckDocument | null;
  outline: unknown | null;
  createdMinsAgo: number;
  source?: "free" | "byok";
}

function insertDeck(uid: string, d: DeckSeed): void {
  db.query(
    `INSERT OR REPLACE INTO decks (id, user_id, title, deck_lang, template, layout_mode,
       slide_count, mode, input_text, audience, purpose, source, status,
       outline_json, content_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'auto', ?, 'topic', ?, 'Beginner developers', 'Explain the basics',
       ?, ?, ?, ?, ?, ?)`,
  ).run(
    d.id,
    uid,
    d.title,
    d.lang,
    d.template,
    d.content?.slides.length ?? 8,
    `Seed input for ${d.title}`,
    d.source ?? "free",
    d.status,
    d.outline ? JSON.stringify(d.outline) : null,
    d.content ? JSON.stringify(d.content) : null,
    iso(d.createdMinsAgo),
    iso(Math.min(d.createdMinsAgo, 5)),
  );
}

function insertJob(uid: string, deckId: string, status: string, errorCode: string | null): void {
  db.query(
    `INSERT OR REPLACE INTO jobs (id, user_id, deck_id, type, status, source,
       idempotency_key, attempt, error_code, created_at, updated_at)
     VALUES (?, ?, ?, 'generate', ?, 'free', ?, 1, ?, ?, ?)`,
  ).run(`job-${deckId}`, uid, deckId, status, `parity-${deckId}`, errorCode, iso(30), iso(29));
}

function setLedger(uid: string, status: string): void {
  db.query(
    `INSERT OR REPLACE INTO credit_ledger (user_id, status, updated_at) VALUES (?, ?, ?)`,
  ).run(uid, status, iso(0));
}

// --- User A: seeded designer-like workspace (credit used) -------------------
const a = await devLogin("parity-a@example.com", "Demo User");
db.query("UPDATE users SET onboarding_done = 1 WHERE id = ?").run(a);
db.query("DELETE FROM decks WHERE user_id = ?").run(a);
insertDeck(a, {
  id: "deck-auth-tech",
  title: "Dasar Autentikasi Web",
  lang: "id",
  template: "technical",
  status: "ready",
  content: clone(SAMPLE_DECK_ID, { template: "technical" }),
  outline: OUTLINE,
  createdMinsAgo: 18,
});
insertDeck(a, {
  id: "deck-lesson-en",
  title: "Recursion with a Stack of Plates",
  lang: "en",
  template: "lesson",
  status: "ready",
  content: clone(SAMPLE_DECK_EN, {
    template: "lesson",
    title: "Recursion with a Stack of Plates",
  }),
  outline: null,
  createdMinsAgo: 60 * 26,
});
insertDeck(a, {
  id: "deck-git-min",
  title: "Git Branching, Gently",
  lang: "en",
  template: "minimal",
  status: "ready",
  content: clone(SAMPLE_DECK_EN, { template: "minimal", title: "Git Branching, Gently" }),
  outline: null,
  createdMinsAgo: 60 * 50,
});
insertDeck(a, {
  id: "deck-overflow",
  title: "Kesalahan Umum (overflow seed)",
  lang: "id",
  template: "technical",
  status: "ready",
  content: overflowDeck,
  outline: null,
  createdMinsAgo: 60 * 30,
});
insertDeck(a, {
  id: "deck-outline",
  title: "Dasar Autentikasi Web",
  lang: "id",
  template: "technical",
  status: "draft_outline",
  content: null,
  outline: OUTLINE,
  createdMinsAgo: 12,
});
insertDeck(a, {
  id: "deck-failed",
  title: "Gagal dibuat (seed)",
  lang: "en",
  template: "minimal",
  status: "draft_outline",
  content: null,
  outline: OUTLINE,
  createdMinsAgo: 90,
});
insertJob(a, "deck-failed", "failed", "config");
insertJob(a, "deck-auth-tech", "done", null);
setLedger(a, "used");

// --- User B: empty workspace, free credit available -------------------------
const b = await devLogin("parity-b@example.com", "Demo User");
db.query("UPDATE users SET onboarding_done = 1 WHERE id = ?").run(b);
setLedger(b, "available");

// --- User C: at the 20-deck limit -------------------------------------------
const c = await devLogin("parity-c@example.com", "Demo User");
db.query("UPDATE users SET onboarding_done = 1 WHERE id = ?").run(c);
db.query("DELETE FROM decks WHERE user_id = ? AND id LIKE 'deck-limit-%'").run(c);
for (let i = 1; i <= 20; i++) {
  insertDeck(c, {
    id: `deck-limit-${String(i).padStart(2, "0")}`,
    title: `Seed deck ${i}`,
    lang: "en",
    template: "minimal",
    status: "ready",
    content: clone(SAMPLE_DECK_EN, { template: "minimal", title: `Seed deck ${i}` }),
    outline: null,
    createdMinsAgo: 60 * i,
  });
}
setLedger(c, "available");

// --- User D: daily free cap exhausted (paused banners) ----------------------
const d = await devLogin("parity-d@example.com", "Demo User");
db.query("UPDATE users SET onboarding_done = 1 WHERE id = ?").run(d);
setLedger(d, "available");
db.query(
  `INSERT OR REPLACE INTO daily_budget (date_utc, spent_units, cap_units) VALUES (?, 200, 200)`,
).run(week());

// --- User E: mid-flow draft outline with free credit still available --------
// The design `new.html?step=outline` state runs on a default (available) credit,
// so the outline-review screens need their own available-credit owner.
const e = await devLogin("parity-e@example.com", "Demo User");
db.query("UPDATE users SET onboarding_done = 1 WHERE id = ?").run(e);
db.query("DELETE FROM decks WHERE user_id = ?").run(e);
insertDeck(e, {
  id: "deck-outline-avail",
  title: "Dasar Autentikasi Web",
  lang: "id",
  template: "technical",
  status: "draft_outline",
  content: null,
  outline: OUTLINE,
  createdMinsAgo: 12,
});
setLedger(e, "available");

// Fresh onboarding user is created by the harness (unique email per run).
console.log(
  JSON.stringify({
    users: {
      a: "parity-a@example.com",
      b: "parity-b@example.com",
      c: "parity-c@example.com",
      d: "parity-d@example.com",
      e: "parity-e@example.com",
    },
    decks: [
      "deck-auth-tech",
      "deck-lesson-en",
      "deck-git-min",
      "deck-overflow",
      "deck-outline",
      "deck-outline-avail",
      "deck-failed",
    ],
  }),
);
