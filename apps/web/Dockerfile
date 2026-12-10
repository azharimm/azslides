# AzSlides web (self-host): build the SPA, serve it with Bun (no nginx needed).
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/pptx/package.json packages/pptx/
RUN bun install
COPY apps/web ./apps/web
COPY packages ./packages
RUN bun run --cwd apps/web build

FROM oven/bun:1
WORKDIR /app
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY apps/web/serve.ts ./apps/web/serve.ts
ENV WEB_PORT=4173
ENV API_ORIGIN=http://api:3000
EXPOSE 4173
CMD ["bun", "run", "apps/web/serve.ts"]
