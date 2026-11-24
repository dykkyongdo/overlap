# 0014 Infrastructure as code: Terraform

- **Status:** Accepted; region amended by [0034](0034-aws-region-us-west-2.md) (`us-west-2`, not `ca-central-1`)
- **Date:** 2026-11-09
- **Amended:** 2026-11-13, with the owner, before M6: who owns the Worker and its Durable Objects ([research 17](../../research/17-deploying-slice-1.md), section 3). 2026-11-23, with the owner, in M6's iteration 5: Hyperdrive is made once with `wrangler hyperdrive create`, not by Terraform, so the database password stays out of state.
- **Decision:** All infrastructure on AWS, Cloudflare and Temporal Cloud is Terraform in `infra/`. State is in an S3 bucket in `us-west-2` (was `ca-central-1`, [0034](0034-aws-region-us-west-2.md)), created once by hand from `infra/bootstrap/`. `infra-plan.yml` posts `terraform plan` on PRs; a person runs `apply` ([0013](0013-ci-cd-workflows.md)).

## Why it matters

Three platforms set up by hand in dashboards can't be reviewed, repeated or rebuilt. One tool across all three means one plan shows every change.

## Options considered

- **Terraform** (chosen). Official providers for AWS (`hashicorp/aws`), Cloudflare (`cloudflare/cloudflare`) and Temporal Cloud (`temporalio/temporalcloud`). The most examples and docs. [S]
- **Pulumi (TypeScript).** Infra in the app's language, but it needs its own state backend and has fewer examples.
- **SST.** Strong on AWS, thinner on Cloudflare, and opinionated about deploys, which overlaps with 0013.

## Evidence

- Provider names and coverage are from memory and haven't been re-checked. [S]

## Consequences

- Terraform owns infrastructure and config (network, RDS, ECS service and desired count, IAM, secrets metadata, the Cloudflare Tunnel, the Workers VPC Service, the Temporal namespace). Hyperdrive is made once by a person with `wrangler hyperdrive create --service-id`, reading the password from Secrets Manager (amended 2026-11-23): the provider's `cloudflare_hyperdrive_config` keeps the password in state, marked sensitive but not write-only [V]. Its id goes in `wrangler.jsonc`. Deploy workflows own only what changes per commit: the worker image, and the Worker itself. `wrangler deploy` in `deploy.yml` owns the Worker, its routes, its Durable Objects and their migrations from `wrangler.jsonc`, and its secrets (amended 2026-11-13): two tools writing one Worker would undo each other [I]. Terraform ignores the ECS service's task definition so it never rolls back an image ([research 01](../../research/01-deploy-pipeline.md)).
- Terraform reads secrets by name (ARN), never by value.
- Pin provider versions and commit `.terraform.lock.hcl`.
- Tag everything `project = overlap`.
