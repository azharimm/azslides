# AzSlides API (self-host): Bun + SQLite, no Chromium, no Workers bindings.
FROM oven/bun:1

WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/pptx/package.json packages/pptx/
COPY apps/web/package.json apps/web/
RUN bun install --production

COPY apps/api ./apps/api
COPY packages/shared ./packages/shared

ENV PORT=3000
ENV SQLITE_PATH=/data/azslides.db
EXPOSE 3000
CMD ["bun", "run", "apps/api/src/dev.ts"]
