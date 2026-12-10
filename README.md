# AzSlides

Open-source AI slide generator (EN & ID). Turn notes into a deck, edit per
slide, and export a **native editable PPTX** (text, code, diagrams, and
speaker notes stay editable in PowerPoint / Google Slides / LibreOffice).

Licence: MIT.

## Status

**Phase 6 done** (see `docs/DEV_PLAN_AzSlides.md` for the full plan;
QA matrix in `docs/QA_PHASE6.md`, numbers in `docs/BENCHMARK.md`):

- Bun workspace monorepo: `apps/web`, `apps/api`, `packages/shared`, `packages/pptx`
- Cloudflare Workers Free skeleton (`wrangler.jsonc`: D1 + KV + Queues + Cron, placeholder IDs for local dev)
- PPTX spike passed: the sample deck builds to an 8-slide 16:9 PPTX whose
  titles, bullets, coloured code, diagram nodes/connectors, and speaker
  notes are all real editable PowerPoint elements (validated with python-pptx)
- Web app (React + TanStack Router + Tailwind): landing, 5-template showcase,
  Google-only auth page with all sign-in states, 3-step onboarding, account
  settings, and privacy/data settings with delete-account confirmation
- Full EN/ID i18n with separate interface/deck language settings
- API auth: Google OAuth code flow, signed-out/session cookies
  (`HttpOnly; SameSite=Lax`, `Secure` on HTTPS/production), `/auth/me`,
  logout, logout-everywhere, settings patch, account deletion.
  D1 migration in `apps/api/db/migrations/0001_auth.sql`; local dev falls
  back to an in-memory store and supports a gated dev-login button
- Full PPTX engine for all 5 templates x 7 layouts: per-theme decorations
  (Minimal accent bar/circles, Technical `>` kicker + code window dots +
  grid/glow background image, Editorial rules/square shapes/corner triangle,
  Lesson top strip/badge/numbered bullets/dashed code, Pitch gradient
  background image), adaptive font sizes, shared code tokenizer
- Golden set validated: ID+EN sample decks x 5 templates open as 8-slide
  16:9 PPTX with editable text/code/diagrams and speaker notes; images only
  as decorative slide backgrounds (`bun run golden && bun run validate:golden`)
- Web `/preview` harness: template/deck switching, slide picker, overflow
  detection after fonts load, and lazy-loaded browser PPTX download
- Six LLM provider adapters (OpenAI, Anthropic, Google, DeepSeek, Workers AI,
  OpenAI-compatible) with timeouts and mapped errors
  (`rejected|billing|model|rate|timeout|expired|invalid|config`); structured
  outline/deck/slide generation treats user text as data and auto-repairs
  invalid JSON exactly once
- BYOK: AES-GCM-encrypted keys cached in KV per user+session+key-epoch with
  a sliding 12h idle TTL; test/activate/status/forget endpoints; purged on
  logout; the key never appears in responses, logs, or storage plaintext
- Atomic free-credit ledger (`available|reserved|used`) with idempotency
  keys, a global daily cap, and KV rate limiting; Settings tabs for
  Provider (6-card grid + Forget-key confirmation) and Usage
- Dashboard, new-deck flow with outline review, Cloudflare Queue AI jobs,
  per-slide editor with AI revise (Before/After + snapshot undo), presenter
  mode, and the final PPTX export modal (overflow gate, no PDF/ZIP)
- Phase 6 hardening: daily cron retention cleanup (failed jobs and deleted
  decks >24h, diagnostic metadata and stale sessions >7d), security headers,
  IDOR/injection/key-leak audit tests, and benchmarks (`bun run bench`)

## Develop

```bash
bun install
bun run dev        # API dev server on http://localhost:3000 (/health)
bun run dev:web    # web app on http://localhost:5173 (proxies auth calls to the API)
bun test           # unit tests
bun run typecheck
bun run lint
bun run spike              # writes output/<slug>-minimal-spike.pptx
bun run validate:spike     # structural checks on the spike file
bun run golden             # build ID+EN sample decks x 5 templates to output/golden/
bun run validate:golden    # structural checks on all 10 golden files
bun run --cwd apps/web build   # production web build to apps/web/dist
```

Google sign-in needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and
`AUTH_REDIRECT_URI` (the API callback URL) in the environment. Until they
are set, `GET /auth/google` returns `503 auth_not_configured` and local
development uses the dev-login button instead.

BYOK encryption needs `KEY_ENCRYPTION_SECRET` in the environment (the local
Bun dev server falls back to a clearly-marked dev-only secret). The daily
free-generation cap is `DAILY_FREE_CAP_UNITS` (default 200).

## Production (Cloudflare Workers)

Live at **https://azslides.azharimm.com** (fallback:
https://azslides.azhari-marzan.workers.dev). One Worker named `azslides`
serves the Hono API, the web SPA (Static Assets from `apps/web/dist`), D1,
KV, the AI job Queue, and the daily cleanup Cron. `wrangler.jsonc` holds the
real resource IDs (D1 `azslides`, KV `azslides-cache`, queues
`azslides-ai-jobs` + dead-letter). Redeploy:

```bash
bun run --cwd apps/web build
bunx wrangler d1 migrations apply azslides --remote   # when migrations change
bunx wrangler deploy
```

Secrets (not in git): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`KEY_ENCRYPTION_SECRET`. Sponsor free-trial creds (`FREE_*` /
`TOKEN_HARBOR_API_KEY`) are optional and currently unset.

## Self-host (Docker, no Chromium)

Single-owner workspace: no public registration and no sponsor free credit,
BYOK only. Three steps:

```bash
cp .env.example .env   # then set KEY_ENCRYPTION_SECRET (openssl rand -hex 32)
docker compose up -d --build
# open http://localhost:8080 and sign in as the local owner, add your AI key in Settings
```

Data (SQLite + BYOK cache) lives in the `azslides-data` volume. The API runs
the same D1 migrations against SQLite automatically on first start.

## Roadmap

Phase 0 setup + PPTX spike -> Phase 1 UI/i18n/Google Auth -> Phase 2 five
templates + PPTX engine -> Phase 3 six AI providers/BYOK -> Phase 4
dashboard/new deck -> Phase 5 editor/presenter/PPTX export -> Phase 6
hardening/self-host/beta. PDF and Slidev ZIP export are deferred post-MVP.
