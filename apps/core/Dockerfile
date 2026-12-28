# syntax=docker/dockerfile:1
# Built from the root of the repo: docker compose build core
FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b AS dependencies
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/core/package.json apps/core/
COPY apps/storefront/package.json apps/storefront/
COPY local local
# The packages of the backend and of each module, if there is one.
RUN --mount=type=cache,target=/root/.npm npm ci -w core $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit

FROM dependencies AS build
COPY apps/core apps/core
RUN npm run build -w core

FROM dependencies AS production
RUN npm prune --omit=dev -w core $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit

FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b
# Security updates since the base image, without the package managers the app never runs.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
# The modules say no "type" in their package.json, because `medusa build` refuses it: Node.js warns
# about each one, at every start and every command.
ENV NODE_ENV=production PATH=/app/node_modules/.bin:$PATH
ENV NODE_OPTIONS="--enable-source-maps --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"
WORKDIR /app/apps/core/.medusa/server
COPY --from=production /app/node_modules /app/node_modules
COPY --from=production /app/package.json /app/
COPY --from=production /app/local /app/local
COPY --from=build /app/apps/core/.medusa/server ./
# The folders that volumes cover belong to the user that runs the app.
RUN mkdir -p static /run/store && chown node:node static /run/store
USER 1000
# Medusa collects statistics by default, and says so at each command.
RUN medusa telemetry --disable
EXPOSE 9000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://localhost:9000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["medusa", "start"]
