# AzSlides

Open-source AI slide generator (EN & ID). Turn notes into a deck, edit per
slide, and export a **native editable PPTX** (text, code, diagrams, and
speaker notes stay editable in PowerPoint / Google Slides / LibreOffice).

Licence: MIT.

## Status

**Phase 1 done** (see `docs/DEV_PLAN_AzSlides.md` for the full plan):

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
bun run --cwd apps/web build   # production web build to apps/web/dist
```

Google sign-in needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and
`AUTH_REDIRECT_URI` (the API callback URL) in the environment. Until they
are set, `GET /auth/google` returns `503 auth_not_configured` and local
development uses the dev-login button instead.

## Roadmap

Phase 0 setup + PPTX spike -> Phase 1 UI/i18n/Google Auth -> Phase 2 five
templates + PPTX engine -> Phase 3 six AI providers/BYOK -> Phase 4
dashboard/new deck -> Phase 5 editor/presenter/PPTX export -> Phase 6
hardening/self-host/beta. PDF and Slidev ZIP export are deferred post-MVP.
