# 1. construction de l'export statique
FROM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_AUTH_MODE=keycloak
ARG NEXT_PUBLIC_KEYCLOAK_URL=http://localhost:8080
ARG NEXT_PUBLIC_KEYCLOAK_REALM=eduplan
ARG NEXT_PUBLIC_KEYCLOAK_CLIENT_ID=eduplan-web
ARG NEXT_PUBLIC_API_URL=http://marie-albert.localhost:8000/api/v1
ARG NEXT_PUBLIC_EDUPLAN_ORGANIZATION=marie-albert
ENV NEXT_PUBLIC_AUTH_MODE=$NEXT_PUBLIC_AUTH_MODE \
    NEXT_PUBLIC_KEYCLOAK_URL=$NEXT_PUBLIC_KEYCLOAK_URL \
    NEXT_PUBLIC_KEYCLOAK_REALM=$NEXT_PUBLIC_KEYCLOAK_REALM \
    NEXT_PUBLIC_KEYCLOAK_CLIENT_ID=$NEXT_PUBLIC_KEYCLOAK_CLIENT_ID \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_EDUPLAN_ORGANIZATION=$NEXT_PUBLIC_EDUPLAN_ORGANIZATION
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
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
