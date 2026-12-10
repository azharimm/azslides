import { LIMITS } from "@azslides/shared";
import { Hono } from "hono";

export const app = new Hono();

app.get("/", (c) => c.json({ name: "AzSlides API", phase: 0, limits: LIMITS }));

app.get("/health", (c) => c.json({ ok: true, service: "azslides-api", phase: 0 }));

export default app;
