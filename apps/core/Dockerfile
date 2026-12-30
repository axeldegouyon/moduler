# syntax=docker/dockerfile:1
# Built from the root of the repo: docker compose build core
FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b AS files
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/admin/package.json apps/admin/
COPY apps/core/package.json apps/core/
COPY apps/storefront/package.json apps/storefront/
COPY local local

# The pages of the admin, with those of the modules.
FROM files AS admin
RUN --mount=type=cache,target=/root/.npm npm ci -w admin $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit
COPY apps/admin apps/admin
RUN npm run build -w admin

# The packages of the backend and of each module, if there is one. The modules also name those that
# build and draw the pages: the backend never loads them.
FROM files AS dependencies
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev -w core $(find local/modules -mindepth 2 -maxdepth 2 -name package.json -printf '-w %h ') --no-audit \
    && cd node_modules && rm -rf next @next @rolldown rolldown vite @tailwindcss tailwindcss \
      lightningcss* lucide-react radix-ui @radix-ui @moduler/admin @moduler/storefront

FROM node:26.15.1-trixie-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b
# Security updates since the base image, without the package managers the app never runs.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production NODE_OPTIONS=--enable-source-maps
WORKDIR /app/apps/core
COPY --from=dependencies /app/node_modules /app/node_modules
COPY --from=dependencies /app/local /app/local
# Node.js runs these files as they are, by removing their types: only the admin is built.
COPY apps/core ./
COPY --from=admin /app/apps/admin/dist /app/apps/admin/dist
# The app only writes the uploads, which a volume covers.
RUN mkdir -p static && chown node:node static
USER 1000
EXPOSE 9000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://localhost:9000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.ts", "serve"]
