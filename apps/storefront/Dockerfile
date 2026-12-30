# syntax=docker/dockerfile:1
# Built from the root of the repo: docker compose build storefront
FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 STANDALONE=1
COPY package.json package-lock.json .npmrc ./
COPY apps/admin/package.json apps/admin/
COPY apps/core/package.json apps/core/
COPY apps/storefront/package.json apps/storefront/
COPY local local
# The packages of the storefront and of each module, whose browser part goes in the pages.
RUN --mount=type=cache,target=/root/.npm npm ci -w storefront $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit
COPY tsconfig.base.json ./
COPY apps/storefront apps/storefront
ARG IMAGE_HOSTS=
RUN npm run build -w storefront

FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b
# Security updates since the base image, without the package managers the app never runs.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 STORE_ROOT=/app
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/storefront/.next/static apps/storefront/.next/static
COPY --from=build --chown=node:node /app/apps/storefront/public apps/storefront/public
# The styles of the themes, which are read while the store runs.
COPY --chown=node:node local/themes local/themes
USER 1000
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD ["node", "-e", "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/storefront/server.js"]
