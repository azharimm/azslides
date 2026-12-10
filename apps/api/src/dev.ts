import app from "./index.ts";

// Local Bun dev server (Workers runtime is exercised later via wrangler dev).
const port = Number(process.env.PORT ?? "3000");
Bun.serve({ port, fetch: app.fetch });
console.log(`AzSlides API dev server http://localhost:${port}`);
