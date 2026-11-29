# The Temporal worker for Fargate on ARM64 (decision 0009). deploy.yml builds it once per
# commit with BUILD_ID set to the commit, and workers-deploy.yml rolls it out; a production image without one
# won't start (worker.ts). The same image runs the migrations as a one-off task (decision 0017)
# with its command replaced by:
#   dbmate --migrations-dir packages/shared/db/migrations --no-dump-schema --wait up
# dbmate reads DATABASE_URL. The owner's infra/prod-sql.sh starts the same task with
#   node packages/workers/src/sql.ts
# to run one SQL statement against the private database (design 0001, M6 iteration 7).
# Build from the repo root:
#   docker build --platform linux/arm64 -f packages/workers/Dockerfile -t overlap-workers .

# Versions outside the catalog, kept by hand: dbmate matches packages/shared/package.json, and
# Node's major matches ci.yml's node-version.
FROM ghcr.io/amacneil/dbmate:2.37.0 AS dbmate

# Debian, not Alpine: Temporal's native bridge ships for glibc only.
FROM node:22.23.5-bookworm-slim
WORKDIR /app
# The slim image has no CA certificates, and Temporal's client reads the system's to check
# Temporal Cloud's TLS certificate: without them it stops with NativeCertsNotFound.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable

# The workspace's manifests first, so a code change doesn't reinstall dependencies.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/workers/package.json packages/workers/
RUN pnpm install --frozen-lockfile --prod --filter @overlap/workers...

# Source as is: Node strips the types, and the workflows are bundled when the worker starts.
COPY packages/shared/src packages/shared/src
COPY packages/shared/db/migrations packages/shared/db/migrations
COPY packages/workers/src packages/workers/src
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate

ARG BUILD_ID=""
ENV NODE_ENV=production BUILD_ID=$BUILD_ID
USER node
CMD ["node", "packages/workers/src/worker.ts"]
