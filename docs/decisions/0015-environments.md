# 0015 Environments: local, previews and prod

- **Status:** Accepted; region amended by [0034](0034-aws-region-us-west-2.md) (`us-west-2`, not `ca-central-1`)
- **Date:** 2026-11-09
- **Amended:** 2026-11-29, with the owner ([research 18](../../research/18-web-on-workers.md), section 4): a web preview calls the production agent through its service binding, so it runs without the admin token and can't act on production. Previews wait for a page worth previewing that isn't the inbox.
- **Decision:** Three places code runs:
  - **Local:** Wrangler for the Workers and Durable Objects, the Temporal dev server, and local Postgres.
  - **Previews:** the web Worker only, per `preview/<name>` branch, behind Cloudflare Access ([0013](0013-ci-cd-workflows.md)).
  - **Prod:** one per platform (Cloudflare account, AWS `us-west-2` (was `ca-central-1`, [0034](0034-aws-region-us-west-2.md)), one Temporal Cloud namespace).

  A staging environment comes when there are users to protect.

## Why it matters

Every full environment doubles the fixed costs (RDS, Temporal Cloud, Fargate) and the setup to maintain. Before there are users, prod itself carries little risk.

## Options considered

- **Local, previews and prod** (chosen).
- **Local, staging and prod.** Safest, but it doubles fixed costs before anyone uses the product.

## Evidence

- Cost reasoning only; Temporal Cloud and RDS prices haven't been checked yet. [I]

## Consequences

- Local dev needs no cloud keys. Texts run as dry run and Claude falls back to keywords, as in the MVP.
- Secrets: AWS Secrets Manager (`overlap/<name>`) is the source of truth for the workers. Cloudflare secrets are set from it with `wrangler secret put` through a pipe, never typed into a chat ([0013](0013-ci-cd-workflows.md)).
- Terraform has no workspace per environment yet. Adding staging later means a second state and a variable for the environment name.
- Prod data must never be copied to local.
