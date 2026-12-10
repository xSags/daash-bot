# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base
ENV NODE_ENV=production \
    DATA_FILE=/app/data/data.json
WORKDIR /app

FROM base AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --omit=dev --no-audit --no-fund

FROM base AS runtime

COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./package.json
COPY --chown=node:node src ./src

RUN mkdir -p /app/data && chown node:node /app/data
USER node

CMD ["node", "src/index.js"]
