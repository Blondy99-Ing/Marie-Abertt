# 1. construction de l'export statique
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# réseau instable : plusieurs reprises plutôt qu'un échec au premier incident
RUN npm ci --no-audit --no-fund --fetch-retries=6 --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=120000
COPY . .
RUN npm run lint && npm run build

# 2. service des fichiers, sans dépendance
FROM node:22-alpine
ENV NODE_ENV=production PORT=3100
WORKDIR /app
COPY --from=build /app/out ./out
COPY scripts/serve.mjs ./scripts/serve.mjs
USER node
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1:3100/ >/dev/null || exit 1
CMD ["node", "scripts/serve.mjs"]
