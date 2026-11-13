# 0014 Infrastructure as code: Terraform

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** All infrastructure on AWS, Cloudflare and Temporal Cloud is Terraform in `infra/`. State is in an S3 bucket in `ca-central-1`, created once by hand from `infra/bootstrap/`. `infra-plan.yml` posts `terraform plan` on PRs; a person runs `apply` ([0013](0013-ci-cd-workflows.md)).

## Why it matters

Three platforms set up by hand in dashboards can't be reviewed, repeated or rebuilt. One tool across all three means one plan shows every change.

## Options considered

- **Terraform** (chosen). Official providers for AWS (`hashicorp/aws`), Cloudflare (`cloudflare/cloudflare`) and Temporal Cloud (`temporalio/temporalcloud`). The most examples and docs. [S]
- **Pulumi (TypeScript).** Infra in the app's language, but it needs its own state backend and has fewer examples.
- **SST.** Strong on AWS, thinner on Cloudflare, and opinionated about deploys, which overlaps with 0013.

## Evidence

- Provider names and coverage are from memory and haven't been re-checked. [S]

## Consequences

- Terraform owns infrastructure and config (network, RDS, ECS service and desired count, IAM, secrets metadata, Workers routes, Durable Object namespaces, the Temporal namespace). Deploy workflows own only what changes per commit: Worker code and the worker image. Terraform ignores the ECS service's task definition so it never rolls back an image ([research 01](../../research/01-deploy-pipeline.md)).
- Terraform reads secrets by name (ARN), never by value.
- Pin provider versions and commit `.terraform.lock.hcl`.
- Tag everything `project = overlap`.

Settled with the owner on 2026-11-13, before M6 ([research 17](../../research/17-deploying-slice-1.md), section 3):

- **`wrangler deploy` owns the Worker and its Durable Objects,** from `wrangler.jsonc` and its migrations, in `deploy.yml`, with the Worker's secrets. Terraform owns the Cloudflare pieces around it: the tunnel, the Workers VPC Service and the Hyperdrive config. Two tools writing one Worker would undo each other, as with the ECS image. This replaces "Durable Object namespaces" in the first bullet above.
