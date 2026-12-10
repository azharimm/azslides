import { createApp } from "./auth.ts";

// Local Bun dev server (Workers runtime is exercised later via wrangler dev).
// Dev login is enabled for local development only; production uses Google.
const app = createApp({
  allowDevLogin: process.env.ALLOW_DEV_LOGIN !== "false",
  // Local-dev only fallback; production must set KEY_ENCRYPTION_SECRET.
  encryptionSecret: process.env.KEY_ENCRYPTION_SECRET ?? "dev-only-secret-do-not-use-in-production",
});
const port = Number(process.env.PORT ?? "3000");
Bun.serve({ port, fetch: app.fetch });
console.log(`AzSlides API dev server http://localhost:${port}`);
