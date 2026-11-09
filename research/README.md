# Research log

Notes behind overlap's decisions: what we looked at, and when. This is background, not the source of truth. Decisions live in [`../docs/decisions/`](../docs/decisions/) and the system in [`../docs/architecture.md`](../docs/architecture.md). Notes can go stale, so each decision copies the evidence it relies on.

Name notes `NN-slug.md`, or group them in a folder per topic. Evidence labels: **[V]** verified at the source, **[S]** secondhand, **[I]** inferred, **[?]** unverified. Screenshots and recordings stay local; only text notes are committed.

| # | Note | Date | Question | Fed into |
| --- | --- | --- | --- | --- |
| 01 | [Deploy pipeline for Cloudflare, Temporal and Fargate](01-deploy-pipeline.md) | 2026-11-09 | How to run CI, previews and deploys on this stack, and the rules around them | [0013](../docs/decisions/0013-ci-cd-workflows.md) |

## To research

Open questions whose answers would firm up Accepted decisions that currently rest on [S] or [?] evidence:

| Question | For |
| --- | --- |
| PIPEDA and BC PIPA: can members' agent state be stored outside Canada? | [0010](../docs/decisions/0010-storage-hybrid.md) |
| Temporal Cloud: pricing, minimum spend, and whether there's a Canadian region | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md) |
| Fargate costs in `ca-central-1` | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md) |
| Next.js 16 on Cloudflare Workers through OpenNext: what works, what doesn't | [0008](../docs/decisions/0008-platform-cloudflare-and-temporal.md) |
| Durable Object jurisdictions, location hints and storage limits | [0010](../docs/decisions/0010-storage-hybrid.md) |
| Canadian SMS: local versus toll-free delivery, and current costs | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| How friend-matching apps (Bumble BFF, Timeleft, 222, Meetup) handle safety for 1:1 introductions | [0002](../docs/decisions/0002-audience-and-v1-scope.md) |
