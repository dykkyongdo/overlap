# 0013 CI/CD: GitHub Actions workflows

- **Status:** Accepted; region amended by [0034](0034-aws-region-us-west-2.md) (`us-west-2`, not `ca-central-1`); triggers and the plan role amended 2026-11-24 in M6 iteration 6 (Amended in M6, below)
- **Date:** 2026-11-09
- **Amended:** 2026-11-29, with the owner ([research 18](../../research/18-web-on-workers.md), section 4): a preview's service binding reaches the production agent, so a web preview must not hold the admin token. `preview.yml` will use `wrangler preview` (the branch feature); `wrangler versions upload` now makes Version URLs. No `preview.yml` is built in slice 2.
- **Decision:** Five GitHub Actions workflows, following the patterns in [research 01](../../research/01-deploy-pipeline.md):

| Workflow | Trigger | Does |
| --- | --- | --- |
| `ci.yml` (exists, extend it) | Every PR and push to `main` | Lint, type check, test and build each package. **A required check** on `main` through branch protection |
| `deploy.yml` | Push to `main` | Runs migrations against RDS, then `wrangler deploy` for the Cloudflare Workers in binding order: member agent (Durable Objects) and webhook first, web last. One at a time, never cancelled |
| `preview.yml` | Push to `preview/<name>` | `wrangler versions upload --preview-alias` for the web Worker only, behind Cloudflare Access, with the URL in the run summary |
| `workers-deploy.yml` | Push to `main` touching `packages/workers/**` or shared packages | Builds an ARM64 image tagged with the commit SHA, pushes to ECR, rolls ECS in `us-west-2`, checks the rollout `COMPLETED`, and promotes the build in Temporal |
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

Rules (in `CLAUDE.md`):

- Only `deploy.yml` and `workers-deploy.yml` deploy production. Never deploy from a laptop.
- Pushing `main` deploys, so ask first. `preview/*` pushes are fine. Delete a preview branch after merge.
- AWS access only through OIDC, with a role scoped to this repo on `main`. No AWS keys in GitHub.
- Secrets live in AWS Secrets Manager or Cloudflare secrets, and are masked in logs. Report any exposure as "KEY EXPOSED".
- Every workflow opens with a header comment saying what it deploys and why, and writes a run summary.
- `infra/deploy-runbook.md` lists the manual steps (bootstrap, Terraform apply, first secrets), saying who does each one.

Settled in the infra round:

- Migrations run as a one-off ECS task with dbmate ([0017](0017-migrations-dbmate.md)).
- The infrastructure-as-code tool is Terraform ([0014](0014-terraform.md)).
- Packages: `web`, `agent`, `workers` and `shared` ([0016](0016-packages-split.md)). The member Durable Objects live in `agent`, so the web Worker can have previews.

Until the new stack exists, `ci.yml` keeps checking `packages/app`, and the Vercel MVP keeps Vercel's own deploys.

## Amended in M6 (2026-11-24, iteration 6)

- **The image is built in `deploy.yml`, not `workers-deploy.yml`.** `deploy.yml` builds the worker image once per commit (ARM64, `BUILD_ID` = the commit), runs the migrations from that same image as a one-off task, then runs `wrangler deploy`. So the migrations always run before code that needs them, and from the commit being deployed.
- **`workers-deploy.yml` runs after `deploy.yml` succeeds** (`workflow_run`), not on its own push trigger. It skips when nothing the worker is built from changed since the image running now; by hand it always runs. Docs-only pushes start neither workflow.
- **`infra-plan.yml` has its own AWS role, scoped to this repo's pull requests,** the one exception to "a role scoped to this repo on `main`". It can only read the Terraform state, so plans run without refresh. Anyone who can push a branch can read the state through it; the state holds no secret, since passwords and keys are write-only or set by hand. Accepted for a one-person repo; put the job behind an environment's approval once others can push.
- **Each deploy job checks its settings and secrets first** (repository variables, the Worker's and the worker's secrets, no placeholder Hyperdrive id) and stops with the missing names before changing anything. The settings are listed in `infra/deploy-runbook.md`.
