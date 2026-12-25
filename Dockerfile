# Dependencies stage
FROM node:22-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# Build stage
FROM deps AS builder
COPY . .
RUN npm run build

# Migrate & seed stage (reuses deps layer without copying or chowning node_modules)
FROM deps AS migrate
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/drizzle ./drizzle
USER node
CMD ["sh", "-c", "./node_modules/.bin/drizzle-kit push --force && ./node_modules/.bin/tsx server/scripts/seed.ts"]

# Production runner stage
FROM node:22-slim AS runner
WORKDIR /app
COPY --from=builder --chown=node:node /app/.output ./
COPY --from=builder --chown=node:node /app/package.json ./
RUN mkdir -p /app/public/uploads && chown node:node /app/public/uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
