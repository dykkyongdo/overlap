# Research log

Notes behind overlap's decisions: what we looked at, and when. This is background, not the source of truth. Decisions live in [`../docs/decisions/`](../docs/decisions/) and the system in [`../docs/architecture.md`](../docs/architecture.md). Notes can go stale, so each decision copies the evidence it relies on.

Name notes `NN-slug.md`, or group them in a folder per topic. Evidence labels: **[V]** verified at the source, **[S]** secondhand, **[I]** inferred, **[?]** unverified. Screenshots and recordings stay local; only text notes are committed.

| # | Note | Date | Question | Fed into |
| --- | --- | --- | --- | --- |
| 01 | [Deploy pipeline for Cloudflare, Temporal and Fargate](01-deploy-pipeline.md) | 2026-11-09 | How to run CI, previews and deploys on this stack, and the rules around them | [0013](../docs/decisions/0013-ci-cd-workflows.md) |
| 02 | [What the v1 stack costs each month](02-costs.md) | 2026-11-09 | Fixed and usage costs: Cloudflare, Temporal Cloud, Fargate, RDS, Twilio | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0015](../docs/decisions/0015-environments.md) |
| 03 | [Where data can live](03-data-residency.md) | 2026-11-09 | Can each piece stay in Canada; PIPEDA and BC PIPA on storing data outside Canada | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0010](../docs/decisions/0010-storage-hybrid.md) |
| 04 | [Next.js 16 on Cloudflare through OpenNext](04-opennext-next16.md) | 2026-11-09 | Does OpenNext run Next.js 16 and the MVP's features | [0008](../docs/decisions/0008-platform-cloudflare-and-temporal.md), [0016](../docs/decisions/0016-packages-split.md) |
| 05 | [What agents can book and pay for](05-agents-booking-and-payments.md) | 2026-11-09 | Can the agent find, book and pay for plans in Canada today; what to build now so payments fit in later | [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) |

## To research

Open questions whose answers would firm up Accepted decisions that currently rest on [S] or [?] evidence:

| Question | For |
| --- | --- |
| BC PIPA: storing private-sector personal information outside Canada (read the statute, or ask a lawyer). PIPEDA is covered in note 03 | [0010](../docs/decisions/0010-storage-hybrid.md) |
| Exact `ca-central-1` prices for Fargate ARM and RDS (AWS Pricing Calculator) | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md) |
| A spike: the MVP's `cacheComponents`, PPR and Server Actions on OpenNext | [0016](../docs/decisions/0016-packages-split.md) |
| Durable Object storage limit per object | [0010](../docs/decisions/0010-storage-hybrid.md) |
| CASL: what an automated text service must include to unsubscribe (is once in the welcome text enough?) | [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| Canadian SMS: delivery on a local versus a toll-free number (prices are in note 02) | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| How friend-matching apps (Bumble BFF, Timeleft, 222, Meetup) handle safety for 1:1 introductions | [0002](../docs/decisions/0002-audience-and-v1-scope.md) |
