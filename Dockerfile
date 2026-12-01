# syntax=docker/dockerfile:1.7

# ---- dependencies -----------------------------------------------------------
FROM node:24.22.3-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- build ------------------------------------------------------------------
FROM node:24.22.3-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

# Placeholders only. Payload's config module is evaluated during `next build`;
# the running container reads the real values from its environment again, so the
# image stays free of secrets and of any deployment-specific URL.
ARG PAYLOAD_SECRET=build-only-placeholder-not-used-at-runtime
ARG DATABASE_URI=mongodb://127.0.0.1:27017/mailyard
ARG APP_URL=http://localhost:3000
ENV PAYLOAD_SECRET=$PAYLOAD_SECRET \
    DATABASE_URI=$DATABASE_URI \
    APP_URL=$APP_URL

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN mkdir -p public && npm run build

# ---- runtime ----------------------------------------------------------------
FROM node:24.22.3-bookworm-slim AS runner
WORKDIR /app
ARG BUILD_VERSION=dev
LABEL org.opencontainers.image.title="Mailyard" \
      org.opencontainers.image.description="Self-hosted Resend-compatible email API, Payload admin and SMTP relay." \
      org.opencontainers.image.version="${BUILD_VERSION}"
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs --home-dir /app nextjs

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder --chown=nextjs:nodejs /app/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=nextjs:nodejs /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/src ./src

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "run", "start"]
