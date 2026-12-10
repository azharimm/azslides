# AzSlides

Open-source AI slide generator (EN & ID). Turn notes into a deck, edit per
slide, and export a **native editable PPTX** (text, code, diagrams, and
speaker notes stay editable in PowerPoint / Google Slides / LibreOffice).

Licence: MIT.

## Status

**Phase 0 done** (see `docs/DEV_PLAN_AzSlides.md` for the full plan):

- Bun workspace monorepo: `apps/web`, `apps/api`, `packages/shared`, `packages/pptx`
- Cloudflare Workers Free skeleton (`wrangler.jsonc`: D1 + KV + Queues + Cron, placeholder IDs for local dev)
- PPTX spike passed: the sample deck builds to an 8-slide 16:9 PPTX whose
  titles, bullets, coloured code, diagram nodes/connectors, and speaker
  notes are all real editable PowerPoint elements (validated with python-pptx)

## Develop

```bash
bun install
bun run dev        # API dev server on http://localhost:3000 (/health)
bun run dev:web    # web shell on http://localhost:5173 (Phase 1 builds the real app)
bun test           # unit tests
bun run typecheck
bun run lint
bun run spike              # writes output/<slug>-minimal-spike.pptx
bun run validate:spike     # structural checks on the spike file
```

## Roadmap

Phase 0 setup + PPTX spike -> Phase 1 UI/i18n/Google Auth -> Phase 2 five
templates + PPTX engine -> Phase 3 six AI providers/BYOK -> Phase 4
dashboard/new deck -> Phase 5 editor/presenter/PPTX export -> Phase 6
hardening/self-host/beta. PDF and Slidev ZIP export are deferred post-MVP.
