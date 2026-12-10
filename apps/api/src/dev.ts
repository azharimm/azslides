import { createApp } from "./auth.ts";
import { sponsorCredsFromEnv } from "./job-service.ts";

// Local Bun dev server (Workers runtime is exercised later via wrangler dev).
// Dev login is enabled for local development only; production uses Google.
const app = createApp({
  allowDevLogin: process.env.ALLOW_DEV_LOGIN !== "false",
  // Local-dev only fallback; production must set KEY_ENCRYPTION_SECRET.
  encryptionSecret: process.env.KEY_ENCRYPTION_SECRET ?? "dev-only-secret-do-not-use-in-production",
  // Sponsor key for the free presentation, when provided locally.
  sponsorCreds: sponsorCredsFromEnv({
    FREE_PROVIDER: process.env.FREE_PROVIDER,
    FREE_API_KEY: process.env.FREE_API_KEY,
    TOKEN_HARBOR_API_KEY: process.env.TOKEN_HARBOR_API_KEY,
    FREE_BASE_URL: process.env.FREE_BASE_URL,
    FREE_MODEL: process.env.FREE_MODEL,
    FREE_ACCOUNT_ID: process.env.FREE_ACCOUNT_ID,
  }),
});
const port = Number(process.env.PORT ?? "3000");
Bun.serve({ port, fetch: app.fetch });
console.log(`AzSlides API dev server http://localhost:${port}`);
