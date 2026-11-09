# 0013 CI/CD: GitHub Actions workflows

- **Status:** Proposed
- **Date:** 2026-11-09
- **Decision:** Five GitHub Actions workflows, following the patterns in [research 01](../../research/01-deploy-pipeline.md):

| Workflow | Trigger | Does |
| --- | --- | --- |
| `ci.yml` (exists, extend it) | Every PR and push to `main` | Lint, type check, test and build each package. **A required check** on `main` through branch protection |
| `deploy.yml` | Push to `main` | Runs migrations against RDS, then `wrangler deploy` for the Cloudflare Workers in binding order: member agent (Durable Objects) and webhook first, web last. One at a time, never cancelled |
| `preview.yml` | Push to `preview/<name>` | `wrangler versions upload --preview-alias` for the web Worker only, behind Cloudflare Access, with the URL in the run summary |
| `workers-deploy.yml` | Push to `main` touching `packages/workers/**` or shared packages | Builds an ARM64 image tagged with the commit SHA, pushes to ECR, rolls ECS in `ca-central-1`, checks the rollout `COMPLETED`, and promotes the build in Temporal |
| `infra-plan.yml` | PR touching `infra/**` | `terraform plan`, posted to the PR. Read-only. **Apply stays manual** |

## Why it matters

Three platforms (Cloudflare, AWS, Temporal) means three ways to deploy something broken. Every step a person can forget belongs in the workflow. For example, if promoting a new worker build in Temporal is manual and gets missed, new runs go to a version with no worker and hang.

## Options considered

- **Five workflows: checks, Cloudflare deploy, previews, worker deploy, infra plan** (proposed).
- **Deploys only, with checks run locally.** Less to maintain, but nothing stops a broken PR, and there's no migrations step.
- **One workflow that deploys everything.** Simpler, but every docs-only push would rebuild the worker image, and the jobs couldn't fail independently.
- **A deploy platform (Cloudflare's Git integration, AWS CodePipeline).** Less YAML, but deploy logic would be split across dashboards.

## Evidence

- The patterns and their reasons are in [research 01](../../research/01-deploy-pipeline.md). [I]
- That GitHub runners can't reach a private RDS directly, so migrations need another route, is our inference. [I]

## Consequences

Rules (added to `CLAUDE.md` once this is accepted):

- Only `deploy.yml` and `workers-deploy.yml` deploy production. Never deploy from a laptop.
- Pushing `main` deploys, so ask first. `preview/*` pushes are fine. Delete a preview branch after merge.
- AWS access only through OIDC, with a role scoped to this repo on `main`. No AWS keys in GitHub.
- Secrets live in AWS Secrets Manager or Cloudflare secrets, and are masked in logs. Report any exposure as "KEY EXPOSED".
- Every workflow opens with a header comment saying what it deploys and why, and writes a run summary.
- `infra/deploy-runbook.md` lists the manual steps (bootstrap, Terraform apply, first secrets), saying who does each one.

Still open, depending on the infra round:

- **How migrations reach a private RDS.** Options: run migrations as a one-off ECS task before the rollout, run them inside the worker at startup, or give the runner a bastion. A one-off ECS task is the likely pick.
- **The infrastructure-as-code tool** (`infra-plan.yml` assumes Terraform).
- **The `packages/` split** (the paths in the triggers above).
- **Previews and member Durable Objects.** Keep Durable Objects in their own Worker, so the web Worker stays stateless and can have previews.

Until the new stack exists, `ci.yml` keeps checking `packages/app`, and the Vercel MVP keeps Vercel's own deploys.
