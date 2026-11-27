# Kirana Talk: one container, no keys needed.
# Both stages use the same Debian (glibc) image so the SQLite native module built into
# node_modules in the first stage is the one that runs in the second.
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- build: install, compile, then drop dev dependencies ----
FROM base AS build
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
# Fail here, with a clear message, if the SQLite binding does not load on this platform.
RUN node -e "require('better-sqlite3')(':memory:').prepare('select 1').get(); console.log('sqlite ok')"
COPY . .
# The build cache is only useful for a second build, which never happens in the image.
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

# ---- run ----
FROM base AS run
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrations and the demo seed run on start (src/instrumentation.ts).
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
