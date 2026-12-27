# syntax=docker/dockerfile:1
# Built from the root of the repo: docker compose build backend
FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b AS dependencies
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/backend/package.json apps/backend/
COPY apps/storefront/package.json apps/storefront/
COPY modules modules
COPY themes themes
# The packages of the backend and of each module.
RUN --mount=type=cache,target=/root/.npm npm ci -w backend $(printf -- '-w %s ' modules/*) --no-audit

FROM dependencies AS build
COPY apps/backend apps/backend
RUN npm run build -w backend

FROM dependencies AS production
RUN npm prune --omit=dev -w backend $(printf -- '-w %s ' modules/*) --no-audit

FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b
# Security updates since the base image, without the package managers the app never runs.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production NODE_OPTIONS=--enable-source-maps PATH=/app/node_modules/.bin:$PATH
WORKDIR /app/apps/backend/.medusa/server
COPY --from=production /app/node_modules /app/node_modules
COPY --from=production /app/package.json /app/
COPY --from=production /app/modules /app/modules
COPY themes /app/themes
COPY --from=build /app/apps/backend/.medusa/server ./
# The folders that volumes cover belong to the user that runs the app.
RUN mkdir -p static /run/store && chown node:node static /run/store
USER 1000
EXPOSE 9000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://localhost:9000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["medusa", "start"]
