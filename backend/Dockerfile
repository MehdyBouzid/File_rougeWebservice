# Contexte de build = racine du dépôt (pas backend/) : l'image embarque aussi
# openapi/openapi.bundle.yaml, que main.ts charge depuis /openapi/ au démarrage.
# Build : docker build -f backend/Dockerfile .   (ou via compose.yaml)
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY backend/ ./
RUN npm run build

FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
# main.ts : resolve(__dirname, '../../openapi/openapi.bundle.yaml') avec __dirname=/app/dist
COPY --chown=node:node openapi/openapi.bundle.yaml /openapi/openapi.bundle.yaml
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node backend/package.json backend/package-lock.json ./
COPY --chown=node:node backend/scripts/migrations.mjs ./scripts/migrations.mjs
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
