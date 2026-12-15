FROM node:22-bookworm-slim AS base

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS builder

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    AUTH_SECRET_KEY=build-only-placeholder-not-for-runtime \
    ./node_modules/.bin/next build

FROM base AS runner

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next-cache/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next-cache/static ./.next-cache/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
