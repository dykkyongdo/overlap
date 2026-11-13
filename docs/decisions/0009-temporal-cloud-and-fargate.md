# 0009 Temporal Cloud, with workers on ECS Fargate in Canada

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Use hosted **Temporal Cloud** (Pay-As-You-Go, namespace in `ca-central-1`). Run our Temporal workers as always-on containers on **AWS ECS Fargate** in `ca-central-1` (Montreal), next to the database ([0010](0010-storage-hybrid.md)).

## Why it matters

Temporal Cloud only keeps workflow history, queues, timers and signals. It never runs our code. Our workflow and activity code runs on workers we host, and a worker holds an outbound gRPC connection open, so it has to stay up. Cloudflare Workers can't host it.

## Options considered

- **Temporal Cloud and Fargate** (chosen). No cluster to run, and AWS keeps the container up. Close to the database and in Canada.
- **Temporal Cloud and Fly.io workers.** The simplest always-on containers. Fly's Toronto region was the suggestion; the user chose AWS.
- **Self-hosted Temporal on one VM.** The cheapest per month, but you run upgrades and backups, and it's a single point of failure.
- **Temporal Cloud with Railway or Render workers.** Simpler dashboards, fewer regions near Canada.

## Evidence

- Fargate ARM in `ca-central-1` is $0.03565 per vCPU-hour and $0.00389 per GB-hour, so one task of 0.25 vCPU and 0.5 GB is about $7.93 a month ([research 13](../../research/13-open-questions-checked.md)). [V] At 1 GB that's about $9.35. [I] A public IPv4 address, with no NAT gateway, adds about $3.65 ([research 02](../../research/02-costs.md)). [S]
- Temporal's guide to deploying workers on Amazon ECS recommends two tasks as the floor for availability. [S]
- Temporal Cloud Pay-As-You-Go has **no base fee**: from $50 per million actions, plus storage, with $150 in credits for 90 days. The earlier worry about a $100+ monthly minimum was wrong ([research 02](../../research/02-costs.md), [Temporal pricing](https://temporal.io/pricing)). [V]
- `ca-central-1` is a supported Temporal Cloud region, so workflow history stays in Canada too ([research 03](../../research/03-data-residency.md), [Temporal Cloud regions](https://docs.temporal.io/cloud/regions)). [V]

## Consequences

- AWS setup: a VPC, an ECR repository, an ECS cluster and service (Fargate, ARM), IAM roles, CloudWatch logs and Secrets Manager. Deploys come from GitHub through OIDC, with no long-lived keys.
- Start with one task; add a second when availability matters. A restart pauses work and loses nothing, because Temporal replays.
- Use Worker Versioning from the start, so deploys don't change code under running workflows. Make promotion of a new build automatic: if it's a manual step and someone forgets it, new runs go to a version with no worker. [I]

Settled with the owner on 2026-11-13, before M6 ([research 17](../../research/17-deploying-slice-1.md), section 2):

- **Worker Versioning with Auto-Upgrade and one worker.** Versioning doesn't stop deploys changing code under running workflows: only a Pinned workflow keeps its version, and only while that version's workers run until it ends, which for a pass is up to about two weeks. So workflows are Auto-Upgrade, there is one worker task, a new build gets no new workflows until the deploy promotes it and reads the promotion back, and workflow changes stay replay-safe with `patched()`, as without versioning. This replaces "so deploys don't change code under running workflows" in the last bullet above.
