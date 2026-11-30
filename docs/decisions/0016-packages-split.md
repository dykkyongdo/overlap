# 0016 Packages: web, agent, workers, shared

- **Status:** Accepted
- **Date:** 2026-11-09
- **Checked:** 2026-11-29 ([research 18](../../research/18-web-on-workers.md)): Cloudflare now recommends vinext, in beta, over OpenNext. The owner kept OpenNext; look again when vinext leaves beta. The evidence below is now [V]: "Version URLs are not generated for Workers that implement a Durable Object".
- **Decision:** A pnpm workspace with these packages:

  ```
  packages/
    app/       the Vercel MVP, kept until the new stack replaces it
    web/       Next.js on Cloudflare Workers through OpenNext: sign-up, pass pages, hosting, admin. Stateless, so it gets previews
    agent/     a Worker with the Twilio webhook and the member Durable Objects (the two-way agent)
    workers/   Temporal workflows and activities, built as a Docker image for ECS Fargate
    shared/    types, the rules (limits, fit not facts), the words in every text, the database schema and queries
  ```

## Why it matters

Each package deploys to a different place on its own schedule. The rules and the words have to be the same everywhere ("one place for behaviour", "one place for words").

## Options considered

- **web / agent / workers / shared** (chosen).
- **web / workers / shared, with the Durable Objects inside the web Worker.** Fewer packages, but Durable Object migrations would stop the web Worker from having previews ([research 01](../../research/01-deploy-pipeline.md)).

## Evidence

- Workers with Durable Object migrations need `wrangler deploy` and can't be preview-uploaded. [S]

## Consequences

- `shared` is source-only (no build step) and must never import from the other packages.
- Anything that crosses a boundary (tool inputs and outputs, pass states, workflow signals) is typed once in `shared`.
- The move from npm to pnpm happens when the workspace is created. CI changes to match.
- `packages/web` has no `proxy.ts`, because OpenNext doesn't run Next.js 16's Node-only Proxy. The admin check moves into the admin layout and pages through `requireAdmin()`. A spike checks `cacheComponents`, PPR and Server Actions on OpenNext before the port ([research 04](../../research/04-opennext-next16.md)).
- `packages/app` is deleted once `web`, `agent` and `workers` serve production.
