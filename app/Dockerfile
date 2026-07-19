# Riscuotilo — immagine per Coolify (build pack: Dockerfile, base directory: app)
# Multi-stage: deps → build → runner (standalone Next.js, ~200MB).
# All'avvio applica le migrazioni Postgres e poi lancia il server.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S riscuotilo && adduser -S riscuotilo -G riscuotilo

# server standalone + asset statici + migrazioni
COPY --from=build --chown=riscuotilo:riscuotilo /app/.next/standalone ./
COPY --from=build --chown=riscuotilo:riscuotilo /app/.next/static ./.next/static
COPY --from=build --chown=riscuotilo:riscuotilo /app/drizzle ./drizzle
COPY --from=build --chown=riscuotilo:riscuotilo /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --chown=riscuotilo:riscuotilo docker-entrypoint.sh ./

USER riscuotilo
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "./docker-entrypoint.sh"]
