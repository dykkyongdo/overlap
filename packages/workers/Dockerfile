# The Temporal worker for Fargate on ARM64 (decision 0009). workers-deploy.yml builds it once per
# commit with BUILD_ID set to the commit, and the same image runs the migrations as a one-off task
# (decision 0017) with its command replaced by:
#   dbmate --migrations-dir packages/shared/db/migrations --no-dump-schema --wait up
# dbmate reads DATABASE_URL. Build from the repo root:
#   docker build --platform linux/arm64 -f packages/workers/Dockerfile -t overlap-workers .

FROM ghcr.io/amacneil/dbmate:2.37.0 AS dbmate

# Debian, not Alpine: Temporal's native bridge ships for glibc only.
FROM node:22.23.5-bookworm-slim
WORKDIR /app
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
