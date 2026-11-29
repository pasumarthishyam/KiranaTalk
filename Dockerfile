# Kirana Talk: one container, no keys needed.
#
# Dependencies are downloaded once. After that Docker works on three things at the same time
# (the app build, the runtime dependencies and ffmpeg), so the wait is the slowest of them,
# not their sum. Every stage that touches node_modules uses the same Debian (glibc) image, so
# the SQLite native module that is installed is the one that runs.
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- every dependency, downloaded once ----
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

# ---- runtime dependencies only ----
# Installed from the npm cache the stage above already filled, so nothing is downloaded twice.
FROM deps AS prod-deps
WORKDIR /prod
# @next/swc-* are the compiler binaries: needed to build, never to run.
RUN cp /app/package.json /app/package-lock.json /app/.npmrc ./ \
  && npm ci --omit=dev --prefer-offline --no-audit --no-fund \
  && rm -rf node_modules/@next/swc-*
# Fail here, with a clear message, if the SQLite binding does not load on this platform.
RUN node -e "require('better-sqlite3')(':memory:').prepare('select 1').get(); console.log('sqlite ok')"

# ---- build the app ----
FROM deps AS build
COPY . .
# The build cache is only useful for a second build, which never happens in the image.
RUN npm run build && rm -rf .next/cache

# ---- ffmpeg as one static binary (amd64 and arm64) ----
# One small download instead of about 130 MB of Debian packages.
FROM mwader/static-ffmpeg:7.1.1 AS ffmpeg

# ---- run ----
FROM base AS run
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/data
COPY --from=ffmpeg /ffmpeg /usr/local/bin/
COPY --from=prod-deps --chown=node:node /prod/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
# What the server reads from disk at run time: config, static files, migrations, seed data.
COPY --chown=node:node package.json next.config.mjs ./
COPY --chown=node:node public ./public
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node seed ./seed
RUN mkdir -p /data && chown node:node /data /app
USER node
# No VOLUME line: hosts such as Railway refuse a Dockerfile that has one. Mount a volume at /data
# from outside instead (docker-compose.yml does; on a host, attach its own volume there).
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrations and the demo seed run on start (src/instrumentation.ts).
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
