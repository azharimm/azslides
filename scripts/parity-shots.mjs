// Parity P0 harness (docs/DEV_PLAN_PARITY.md): screenshot every state in
// azslides-design/src/screens.json against the local live app, 1440 + the
// dark / id / 390 / full variants flagged per screen (same naming as shoot.py).
//
// Prerequisites:
//   API:  SQLITE_PATH=/tmp/azparity.db ALLOW_DEV_LOGIN=true bun apps/api/src/dev.ts   (:3000)
//   Seed: SQLITE_PATH=/tmp/azparity.db bun scripts/parity-seed.ts
//   Web:  bun run --cwd apps/web dev   (vite :5173, proxies /auth etc. to :3000)
// Run:    bun scripts/parity-shots.mjs
// Env:    WEB_BASE (default http://127.0.0.1:5173),
//         DESIGN_DIR (default /data/shared_openbot_data/azslides-design),
//         AZ_CHROME_PATH (override Chromium executable)
// Output: parity-out/<shot>.png + parity-out/report.json
//         (status ok | blocked + reason; blocked states keep their png when taken)

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const WEB = process.env.WEB_BASE ?? "http://127.0.0.1:5173";
const DESIGN_DIR = process.env.DESIGN_DIR ?? "/data/shared_openbot_data/azslides-design";
const OUT = new URL("../parity-out", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// The daily free budget is global (spent_units is a single row per UTC day), so
// the seed's "paused" user cannot be told apart from the "available" user via
// the API alone. Toggle the shared row per capture: exhausted for `*-paused`
// screens, reset otherwise. Skipped silently when SQLITE_PATH is not provided.
const SQLITE_PATH = process.env.SQLITE_PATH;
let parityDb = null;
if (SQLITE_PATH && existsSync(SQLITE_PATH)) {
  try {
    parityDb = new Database(SQLITE_PATH);
    parityDb.exec("PRAGMA busy_timeout = 4000");
  } catch {
    parityDb = null;
  }
}
const TODAY_UTC = new Date().toISOString().slice(0, 10);
function setDailyBudget(paused) {
  if (!parityDb) return;
  try {
    parityDb
      .query(
        "INSERT INTO daily_budget (date_utc, spent_units, cap_units) VALUES (?, 0, 200) ON CONFLICT(date_utc) DO NOTHING",
      )
      .run(TODAY_UTC);
    if (paused) {
      parityDb
        .query("UPDATE daily_budget SET spent_units = cap_units WHERE date_utc = ?")
        .run(TODAY_UTC);
    } else {
      parityDb.query("UPDATE daily_budget SET spent_units = 0 WHERE date_utc = ?").run(TODAY_UTC);
    }
  } catch {
    /* best effort — never fail a capture because of the toggle */
  }
}

const RUN_TAG = String(Date.now());
const USERS = {
  a: "parity-a@example.com", // seeded decks, free credit used
  b: "parity-b@example.com", // empty, credit available
  c: "parity-c@example.com", // 20 decks (limit)
  d: "parity-d@example.com", // daily cap exhausted (paused)
  e: "parity-e@example.com", // draft outline, free credit still available
};
const DECKS = {
  authTech: "deck-auth-tech",
  lessonEn: "deck-lesson-en",
  overflow: "deck-overflow",
  outline: "deck-outline",
  outlineAvail: "deck-outline-avail",
};

class Blocked extends Error {}

// Sample content from the design mockup (new.js S defaults). The design's input
// screen is captured with these filled, so the live harness reproduces them to
// compare layout rather than an artificially empty form. Notes stay Indonesian
// (design constant); audience/goal follow the UI language.
const DESIGN_NOTES =
  "Sesi komunitas 15 menit: autentikasi web untuk developer pemula.\n" +
  "- beda autentikasi & otorisasi\n" +
  "- alur login: browser → server → sesi\n" +
  "- jangan simpan password mentah (kasih contoh kode hash)\n" +
  "- sesi vs token, bandingkan secara netral\n" +
  "- kesalahan umum yang sering terjadi\n" +
  "- checklist singkat sebelum rilis";
const DESIGN_AUD = (lang) => (lang === "id" ? "Developer pemula" : "Beginner developers");
const DESIGN_GOAL = (lang) => (lang === "id" ? "Menjelaskan dasar" : "Explain the basics");

async function fillDesignInput(page, lang) {
  const ta = page.locator("#deck-input, textarea").first();
  if (await ta.isVisible().catch(() => false)) await ta.fill(DESIGN_NOTES);
  const aud = page.locator("#aud");
  if (await aud.isVisible().catch(() => false)) await aud.fill(DESIGN_AUD(lang));
  const goal = page.locator("#goal");
  if (await goal.isVisible().catch(() => false)) await goal.fill(DESIGN_GOAL(lang));
  // The design shots have no field focused; drop the last focus ring.
  await page.evaluate(() => document.activeElement?.blur?.());
}

function chromePath() {
  if (process.env.AZ_CHROME_PATH) return process.env.AZ_CHROME_PATH;
  const cache = join(homedir(), ".cache/ms-playwright");
  const candidates = [];
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      candidates.push(join(cache, dir, "chrome-headless-shell-linux-arm64/chrome-headless-shell"));
      candidates.push(join(cache, dir, "chrome-linux-arm64/chrome"));
      candidates.push(join(cache, dir, "chrome-linux/chrome"));
    }
  }
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error("Chromium not found; set AZ_CHROME_PATH");
  return found;
}

async function settle(page, ms = 800) {
  await page.waitForLoadState("load").catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
}

async function login(page, email) {
  await page.goto(`${WEB}/auth`, { waitUntil: "load" });
  const me = await page.evaluate(async (em) => {
    const r = await fetch("/auth/dev-login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: em }),
    });
    if (!r.ok) return `dev-login ${r.status}`;
    const me = await fetch("/auth/me");
    return me.ok ? "ok" : `me ${me.status}`;
  }, email);
  if (me !== "ok")
    throw new Blocked(
      `login failed for ${email}: ${me} (is the API up with ALLOW_DEV_LOGIN and SQLITE_PATH?)`,
    );
}

async function gotoDeck(page, id) {
  await page.goto(`${WEB}/deck/${id}`, { waitUntil: "load" });
  await settle(page, 1200);
  const url = page.url();
  if (!url.includes(`/deck/${id}`)) throw new Blocked(`deck route redirected to ${url}`);
}

async function clickText(page, names, timeout = 6000) {
  for (const name of names) {
    const loc = page.getByText(name, { exact: false }).first();
    if (await loc.isVisible().catch(() => false)) {
      await loc.click({ timeout });
      return true;
    }
  }
  return false;
}

async function deckMenuAction(page, names) {
  const menuBtn = page
    .locator(
      'button[aria-label*="action" i], button[aria-label*="aksi" i], button[aria-label*="menu" i]',
    )
    .first();
  if (!(await menuBtn.isVisible().catch(() => false)))
    throw new Blocked("deck card action menu button not found");
  await menuBtn.click();
  await page.waitForTimeout(400);
  if (!(await clickText(page, names))) throw new Blocked(`menu item not found: ${names.join("/")}`);
  await page.waitForTimeout(600);
}

// --- Per-screen capture implementations -------------------------------------
// Each receives (page, variant) where variant = {theme, lang, deckLang, mobile, full}.
// Throw Blocked(reason) when the live app cannot reach the design state.
const CAPTURES = {
  landing: async (p, v) => {
    // screens.json captures the hero frozen at t=12500 (deck ready); the extra
    // shoot.py state freezes the outline stage at t=6300.
    const t = v.shot === "landing-outline-1440" ? 6300 : 12500;
    await p.goto(`${WEB}/?t=${t}&freeze=1`, { waitUntil: "load" });
    await settle(p);
  },
  templates: async (p) => {
    await p.goto(`${WEB}/templates`, { waitUntil: "load" });
    await settle(p);
  },
  auth: async (p, v) => {
    await p.goto(`${WEB}/auth${v.state ? `?state=${v.state}` : ""}`, { waitUntil: "load" });
    await settle(p);
  },

  "onb-1": async (p) => {
    await login(p, `parity-onb-${RUN_TAG}@example.com`);
    await p.goto(`${WEB}/onboarding`, { waitUntil: "load" });
    await settle(p);
  },
  "onb-2": async (p) => {
    await CAPTURES["onb-1"](p);
    if (!(await clickText(p, ["Continue", "Lanjut"])))
      throw new Blocked("onboarding Continue button not found");
    await settle(p, 600);
  },
  "onb-3": async (p) => {
    await CAPTURES["onb-2"](p);
    if (!(await clickText(p, ["Continue", "Lanjut"])))
      throw new Blocked("onboarding Continue (step 2) not found");
    await settle(p, 600);
  },

  dash: async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/dashboard`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "dash-empty": async (p) => {
    await login(p, USERS.b);
    await p.goto(`${WEB}/dashboard`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "dash-limit": async (p) => {
    await login(p, USERS.c);
    await p.goto(`${WEB}/dashboard`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "dash-paused": async (p) => {
    await login(p, USERS.d);
    await p.goto(`${WEB}/dashboard`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "dash-failed": async (p) => {
    await CAPTURES.dash(p);
  }, // seeded failed deck card/banner on user A
  "dash-rename": async (p) => {
    await CAPTURES.dash(p);
    await deckMenuAction(p, ["Rename", "Ganti nama"]);
  },
  "dash-dup": async (p) => {
    await CAPTURES.dash(p);
    await deckMenuAction(p, ["Duplicate", "Duplikat"]);
  },
  "dash-delete": async (p) => {
    await CAPTURES.dash(p);
    await deckMenuAction(p, ["Delete", "Hapus"]);
  },

  "new-input": async (p, v) => {
    await login(p, USERS.b);
    await p.goto(`${WEB}/new`, { waitUntil: "load" });
    await settle(p, 800);
    await fillDesignInput(p, v.lang);
    await settle(p, 600);
  },
  "new-input-deckid": async (p, v) => {
    await CAPTURES["new-input"](p, v);
  }, // deckLang=id set via init script
  "new-input-over": async (p, v) => {
    await CAPTURES["new-input"](p, v);
    // Design over-limit state is Notes mode with the sample text repeated.
    await clickText(p, ["Notes"]);
    await settle(p, 400);
    const ta = p.locator('textarea, input[placeholder*="Web authentication"]').first();
    if (!(await ta.isVisible().catch(() => false)))
      throw new Blocked("new-deck notes textarea / topic input not found");
    await ta.fill(`${DESIGN_NOTES}\n`.repeat(40).slice(0, 12480));
    await settle(p, 600);
  },
  "new-input-used": async (p, v) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/new`, { waitUntil: "load" });
    await settle(p, 800);
    await fillDesignInput(p, v.lang);
    await settle(p, 600);
  },
  "new-input-paused": async (p, v) => {
    await login(p, USERS.d);
    await p.goto(`${WEB}/new`, { waitUntil: "load" });
    await settle(p, 800);
    await fillDesignInput(p, v.lang);
    await settle(p, 600);
  },
  "new-input-key": async () => {
    throw new Blocked("needs an active BYOK key (no valid provider key in dev env)");
  },
  "new-outline": async (p) => {
    await login(p, USERS.e);
    await p.goto(`${WEB}/new?deck=${DECKS.outlineAvail}`, { waitUntil: "load" });
    await settle(p, 1500);
  },
  "new-outline-resume": async (p) => {
    await login(p, USERS.e);
    await p.goto(`${WEB}/new?deck=${DECKS.outlineAvail}&resume=1`, { waitUntil: "load" });
    await settle(p, 1500);
  },
  "new-outline-gen": async () => {
    throw new Blocked(
      "transient AI job state; needs a valid AI provider key to run outline generation",
    );
  },
  "new-gen": async () => {
    throw new Blocked(
      "transient AI job state; needs a valid AI provider key to run slide generation",
    );
  },
  "new-gen-preview": async () => {
    throw new Blocked(
      "transient AI job state; needs a valid AI provider key to run slide generation",
    );
  },
  "new-fail": async (p) => {
    await login(p, USERS.b);
    await p.goto(`${WEB}/new`, { waitUntil: "load" });
    await settle(p, 1000);
    const ta = p.locator('input[placeholder*="Web authentication"], textarea').first();
    if (!(await ta.isVisible().catch(() => false)))
      throw new Blocked("new-deck topic input not found");
    await ta.fill("Web authentication basics for beginner developers");
    if (!(await clickText(p, ["Create outline", "Buat kerangka"])))
      throw new Blocked("Create outline button not found");
    const ok = await p
      .getByText(/could not|not used|gagal|tidak terpakai/i)
      .first()
      .waitFor({ timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    if (!ok)
      throw new Blocked(
        "generation did not reach the fail state within 20s (no AI key / no queue worker in local dev)",
      );
    await settle(p, 500);
  },
  "new-done": async () => {
    throw new Blocked(
      "post-generation done screen requires a completed AI generation (no valid provider key in dev env)",
    );
  },

  ed: async (p) => {
    await login(p, USERS.a);
    await gotoDeck(p, DECKS.authTech);
  },
  "ed-code": async (p) => {
    await CAPTURES.ed(p);
    const t = p.locator("button").filter({ hasText: "Jangan simpan password mentah" }).first();
    if (!(await t.isVisible().catch(() => false)))
      throw new Blocked("code-slide thumbnail not clickable/found in rail");
    await t.click();
    await settle(p, 700);
  },
  "ed-overflow": async (p) => {
    await login(p, USERS.a);
    await gotoDeck(p, `${DECKS.overflow}?slide=6`);
  },
  "ed-ai-locked": async (p) => {
    await CAPTURES["ed-overflow"](p);
    if (!(await clickText(p, ["AI revise"]))) throw new Blocked("AI revise tab not found");
    await settle(p, 700);
  },
  "ed-ai-working": async () => {
    throw new Blocked(
      "needs active BYOK key + running revise job (no valid provider key in dev env)",
    );
  },
  "ed-ai-compare": async () => {
    throw new Blocked("needs a completed BYOK revise job (no valid provider key in dev env)");
  },
  "ed-save-failed": async (p) => {
    await login(p, USERS.a);
    await p.route("**/decks/**", async (route) => {
      if (["PATCH", "PUT", "POST"].includes(route.request().method())) return route.abort();
      return route.continue();
    });
    await gotoDeck(p, `${DECKS.authTech}?slide=2`);
    const title = p.locator("#dTitle, textarea, input").first();
    if (!(await title.isVisible().catch(() => false)))
      throw new Blocked("editor title/content field not found to edit");
    await title.fill("Judul hasil edit (save gagal)");
    await p.evaluate(() => document.activeElement?.blur?.());
    await settle(p, 2000);
  },
  "ed-export": async (p) => {
    await CAPTURES["ed-overflow"](p);
    const btn = p.getByRole("button", { name: /export|ekspor/i }).first();
    if (!(await btn.isVisible().catch(() => false))) throw new Blocked("Export button not found");
    await btn.click();
    await settle(p, 900);
  },
  "ed-export-progress": async (p) => {
    await CAPTURES.ed(p);
    const btn = p.getByRole("button", { name: /export|ekspor/i }).first();
    if (!(await btn.isVisible().catch(() => false))) throw new Blocked("Export button not found");
    await btn.click();
    await settle(p, 300);
    const confirm = p.locator(".modal .m-ft .btn.primary").first();
    if (!(await confirm.isVisible().catch(() => false)))
      throw new Blocked("export confirm button not found in modal");
    await confirm.click();
    await p.waitForTimeout(250);
  },
  "ed-export-done": async (p) => {
    await CAPTURES.ed(p);
    const btn = p.getByRole("button", { name: /export|ekspor/i }).first();
    if (!(await btn.isVisible().catch(() => false))) throw new Blocked("Export button not found");
    await btn.click();
    await settle(p, 400);
    const confirm = p.locator(".modal .m-ft .btn.primary").first();
    if (!(await confirm.isVisible().catch(() => false)))
      throw new Blocked("export confirm button not found in modal");
    await confirm.click();
    const ok = await p
      .getByText(/Export ready|Ekspor siap/i)
      .first()
      .waitFor({ timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    if (!ok) throw new Blocked("export did not reach done state within 20s");
    await settle(p, 600);
  },
  "ed-export-error": async () => {
    throw new Blocked(
      "PPTX generation runs client-side; no network failure path to force an error state in dev harness",
    );
  },

  pr: async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/present/${DECKS.authTech}?slide=3&hud=1&clean=1`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "pr-presenter": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/present/${DECKS.authTech}?view=presenter&slide=4&hud=1&clean=1&sec=1`, {
      waitUntil: "load",
    });
    await settle(p, 1200);
  },
  "pr-overview": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/present/${DECKS.authTech}?ov=1&hud=1&slide=4&clean=1`, {
      waitUntil: "load",
    });
    await settle(p, 1200);
  },
  "pr-lesson": async (p) => {
    await p.goto(`${WEB}/present?example=lesson&slide=3&hud=1&clean=1`, { waitUntil: "load" });
    await settle(p, 1200);
  },

  "st-provider": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/settings?tab=provider`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "st-provider-compat": async (p) => {
    await CAPTURES["st-provider"](p);
    if (!(await clickText(p, ["OpenAI-compatible"])))
      throw new Blocked("OpenAI-compatible provider card not found");
    await settle(p, 700);
  },
  "st-provider-testing": async () => {
    throw new Blocked("needs a BYOK key test in flight (no valid provider key in dev env)");
  },
  "st-provider-ready": async () => {
    throw new Blocked(
      "needs an active BYOK key validated by a real provider (no valid provider key in dev env)",
    );
  },
  "st-err-rejected": async () => {
    throw new Blocked(
      "needs a BYOK key test against a real provider (no valid provider key in dev env)",
    );
  },
  "st-err-billing": async () => {
    throw new Blocked(
      "needs a BYOK key test against a real provider (no valid provider key in dev env)",
    );
  },
  "st-err-model": async () => {
    throw new Blocked(
      "needs a BYOK key test against a real provider (no valid provider key in dev env)",
    );
  },
  "st-err-rate": async () => {
    throw new Blocked(
      "needs a BYOK key test against a real provider (no valid provider key in dev env)",
    );
  },
  "st-err-timeout": async () => {
    throw new Blocked(
      "needs a BYOK key test against a real provider (no valid provider key in dev env)",
    );
  },
  "st-expired": async () => {
    throw new Blocked("needs an expired BYOK session state (no valid provider key in dev env)");
  },
  "st-forget": async () => {
    throw new Blocked("forget-key modal requires an active BYOK key (none in dev env)");
  },
  "st-usage": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/settings?tab=usage`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "st-account": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/settings?tab=account`, { waitUntil: "load" });
    await settle(p, 1200);
  },
  "st-data": async (p) => {
    await login(p, USERS.a);
    await p.goto(`${WEB}/settings?tab=privacy`, { waitUntil: "load" });
    await settle(p, 1200);
  },
};
CAPTURES["auth-redirecting"] = async (p) => CAPTURES.auth(p, { state: "redirecting" });
CAPTURES["auth-cancelled"] = async (p) => CAPTURES.auth(p, { state: "cancelled" });
CAPTURES["auth-error"] = async (p) => CAPTURES.auth(p, { state: "error" });
CAPTURES["auth-blocked"] = async (p) => CAPTURES.auth(p, { state: "blocked" });
CAPTURES["auth-created"] = async (p) => CAPTURES.auth(p, { state: "created" });

// --- Job list from screens.json ---------------------------------------------
const screens = JSON.parse(readFileSync(join(DESIGN_DIR, "src/screens.json"), "utf8"));
const jobs = [];
for (const group of screens) {
  for (const [name, , , , flags] of group[3]) {
    const f = (flags ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const base = {
      screen: name,
      theme: "light",
      lang: "en",
      deckLang: "en",
      mobile: false,
      full: false,
    };
    jobs.push({ ...base, shot: `${name}-1440` });
    if (f.includes("dark")) jobs.push({ ...base, theme: "dark", shot: `${name}-1440-dark` });
    if (f.includes("id")) jobs.push({ ...base, lang: "id", shot: `${name}-1440-id` });
    if (f.includes("m")) jobs.push({ ...base, mobile: true, shot: `${name}-390` });
    if (f.includes("full")) {
      jobs.push({ ...base, full: true, shot: `${name}-full-1440` });
      jobs.push({ ...base, theme: "dark", full: true, shot: `${name}-full-1440-dark` });
    }
  }
}
// shoot.py extras
jobs.push(
  {
    screen: "landing",
    theme: "dark",
    lang: "en",
    deckLang: "en",
    mobile: true,
    full: true,
    shot: "landing-390-dark",
  },
  {
    screen: "landing",
    theme: "light",
    lang: "en",
    deckLang: "en",
    mobile: false,
    full: false,
    shot: "landing-outline-1440",
  },
);
for (const j of jobs) if (j.screen === "new-input-deckid") j.deckLang = "id";

const browser = await chromium.launch({ executablePath: chromePath(), args: ["--no-sandbox"] });
const report = [];
const only = process.argv[2];
for (const job of jobs) {
  if (only && !job.shot.includes(only)) continue;
  const fn = CAPTURES[job.screen];
  const entry = {
    shot: job.shot,
    screen: job.screen,
    variant: job,
    status: "ok",
    reason: null,
    file: null,
  };
  const ctx = await browser
    .newContext({
      viewport: job.mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: job.mobile ? 2 : 1,
      locale: job.lang === "id" ? "id-ID" : "en-US",
    })
    .catch(() => null);
  if (!ctx || !fn) {
    entry.status = "blocked";
    entry.reason = !fn ? `no capture mapping for screen ${job.screen}` : "browser context failed";
    report.push(entry);
    continue;
  }
  try {
    await ctx.addInitScript(
      ({ theme, lang, deckLang }) => {
        try {
          localStorage.setItem("azslides:theme", theme);
          localStorage.setItem("azslides_ui_lang", lang);
          localStorage.setItem("azslides_deck_lang", deckLang);
        } catch {}
      },
      { theme: job.theme, lang: job.lang, deckLang: job.deckLang },
    );
    const page = await ctx.newPage();
    setDailyBudget(job.screen.includes("paused"));
    await fn(page, job);
    const file = `${job.shot}.png`;
    // Mirror shoot.py: mobile variants are full-page except the presenter.
    const fullPage = job.full || (job.mobile && !job.screen.startsWith("pr"));
    if (fullPage) {
      // shoot.py pre-scrolls the page (lazy/entrance animations) then returns to
      // the top, and unfixes the bottom nav so it lands in flow at the page end.
      const h = await page.evaluate("document.body.scrollHeight");
      for (let y = 0; y < h; y += 450) {
        await page.evaluate((yy) => window.scrollTo(0, yy), y);
        await page.waitForTimeout(70);
      }
      await page.waitForTimeout(800);
      await page.evaluate("window.scrollTo(0, 0)");
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        const m = document.querySelector(".mnav");
        if (m) m.style.position = "static";
      });
    }
    await page.screenshot({ path: join(OUT, file), fullPage });
    entry.file = file;
  } catch (e) {
    entry.status = "blocked";
    entry.reason = e instanceof Blocked ? e.message : String(e?.message ?? e).slice(0, 300);
    try {
      const page = ctx.pages()[0];
      if (page)
        await page
          .screenshot({ path: join(OUT, `${job.shot}.png`), fullPage: job.full })
          .then(() => {
            entry.file = `${job.shot}.png`;
          })
          .catch(() => {});
    } catch {}
  } finally {
    await ctx.close().catch(() => {});
    report.push(entry);
    console.log(
      `${entry.status === "ok" ? "OK     " : "BLOCKED"} ${job.shot}${entry.reason ? ` — ${entry.reason}` : ""}`,
    );
  }
}
await browser.close();
writeFileSync(
  join(OUT, "report.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), jobs: report }, null, 2),
);
const ok = report.filter((r) => r.status === "ok").length;
console.log(
  `\n${ok}/${report.length} captured, ${report.length - ok} blocked. Report: parity-out/report.json`,
);
