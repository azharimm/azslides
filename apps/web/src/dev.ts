import { LIMITS } from "@azslides/shared";

// Phase 0 shell only. The real TanStack app lands in Phase 1 (DEV_PLAN v1.1).
const port = Number(process.env.PORT ?? "5173");
Bun.serve({
  port,
  fetch() {
    return new Response(
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>AzSlides</title>
<body style="font-family:system-ui;margin:3rem">
<h1>AzSlides</h1>
<p>Phase 0 web shell. TanStack app arrives in Phase 1.</p>
<p>Confirmed limits: ${LIMITS.inputChars} chars, ${LIMITS.minSlides}-${LIMITS.maxSlides} slides, ${LIMITS.maxDecks} decks, ${LIMITS.maxBytesPerAccount} bytes/account.</p>
</body></html>`,
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );
  },
});
console.log(`AzSlides web shell http://localhost:${port}`);
