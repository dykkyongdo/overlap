# 0034 AWS and Temporal Cloud in us-west-2 (Oregon), not Canada

- **Status:** Accepted
- **Date:** 2026-11-19, with the owner, during M6 iteration 4
- **Decision:** Run the AWS stack (RDS Postgres, the Fargate worker, ECR, Secrets Manager, the Terraform state bucket) and the Temporal Cloud namespace in **`us-west-2` (Oregon)**. This replaces the `ca-central-1` region in [0009](0009-temporal-cloud-and-fargate.md), [0010](0010-storage-hybrid.md), [0013](0013-ci-cd-workflows.md), [0014](0014-terraform.md) and [0015](0015-environments.md), and the region in [0003](0003-canada-first.md)'s consequences; the rest of each stands. [0033](0033-texts-live-in-postgres.md) loses one of its reasons (Postgres no longer keeps words in Canada). It reverses neither [0003](0003-canada-first.md) (members are still in Canada) nor [0023](0023-texting-in-canada.md).

## Why it matters

The AWS account lives in the owner's own organization, whose region policy (an SCP attached to the root, `AdvancedModeRegionRestrictionSecurityControlPolicy`) denies almost everything outside `us-east-1`, `us-east-2` and `us-west-2`, `ca-central-1` included. [V] Opening a region means editing that policy either way. The owner chose Oregon over opening Canada.

## Options considered

- **us-west-2, Oregon** (chosen). The closest open region to Vancouver, so the lowest latency to members and to Cloudflare's Seattle edge [I]. Its statement in the SCP (`UsWest2Partitional`) still has to go, because today it allows only sign-in, support and a few Bedrock calls there. [V]
- **ca-central-1, Montreal** (0009 and 0010 as written). Keeps every record in Canada. Needs `ca-central-1` added to the SCP's `RegionFloor`.
- **us-east-2, Ohio.** The only region open today with no SCP edit, but the farthest of the three from Vancouver.

## Evidence

- The SCP's three statements, read from the management account on 2026-11-19: `RegionFloor` denies every action except a few Bedrock ones outside `us-east-1`, `us-east-2` and `us-west-2`; `UsEast1Partitional` and `UsWest2Partitional` then allow only global or identity services in those two. [V]
- PIPEDA and BC PIPA allow storing personal information outside Canada with notice and reasonable security (0010's Evidence; [research 03](../../research/03-data-residency.md), [07](../../research/07-bc-pipa-and-storage-limits.md)). [S]
- Temporal Cloud supports `aws-us-west-2` ([Temporal Cloud regions](https://docs.temporal.io/cloud/regions)). [S]
- Fargate ARM in `us-west-2` is about $0.03238 per vCPU-hour and $0.00356 per GB-hour, a little cheaper than `ca-central-1`. [S]

## Consequences

- **The owner edits the SCP first**: delete its `UsWest2Partitional` statement (from the management account). Until then Terraform can't create anything in Oregon. Every account in the organization gets Oregon too.
- **All of overlap's data is in the US now:** Postgres, Temporal's workflow history, and the member Durable Objects (already in the `us` jurisdiction). The privacy policy says the US, not "Canada except the Durable Objects". The open question for a lawyer before launch grows from the Durable Objects to all storage.
- `infra/` uses `us-west-2` (the provider, the state bucket, the subnets' zones, `temporal_address`). Iteration 5 creates the Temporal namespace in `aws-us-west-2`.
- If the "advanced mode" console setting that made the SCP is changed later, check that it hasn't put `UsWest2Partitional` back. [?]
