# syntax=docker/dockerfile:1
# Built from the root of the repo: docker compose build core
FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b AS dependencies
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/core/package.json apps/core/
COPY apps/storefront/package.json apps/storefront/
COPY local local
# The packages of the backend and of each module, if there is one. The sign-in also works inside
# Next.js and Vitest, so npm brings them from the storefront: the backend never loads them.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev -w core $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit \
    && rm -rf node_modules/next node_modules/@next node_modules/@rolldown

FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b
# Security updates since the base image, without the package managers the app never runs.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production NODE_OPTIONS=--enable-source-maps
WORKDIR /app/apps/core
COPY --from=dependencies /app/node_modules /app/node_modules
COPY --from=dependencies /app/local /app/local
# Node.js runs these files as they are, by removing their types: there is nothing to build.
COPY apps/core ./
# The app only writes the uploads, which a volume covers, and what the sandboxes receive.
RUN mkdir -p static .sandbox && chown node:node static .sandbox
USER 1000
EXPOSE 9000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://localhost:9000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.ts", "serve"]
