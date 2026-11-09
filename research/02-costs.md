# 02 What the v1 stack costs each month

- **Date:** 2026-11-09
- **Question:** What does the stack in [0008](../docs/decisions/0008-platform-cloudflare-and-temporal.md)–[0010](../docs/decisions/0010-storage-hybrid.md) cost each month before there are users, and how does it grow?
- **Labels:** **[V]** read on the provider's own pricing page today; **[S]** third-party pricing tables or us-east-1 figures, not re-checked for `ca-central-1`; **[I]** our estimate. Prices in USD.

## Fixed monthly costs (no users)

| Item | Cost | Source |
| --- | --- | --- |
| Cloudflare Workers Paid | $5 minimum | [V] [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) (examples add "minimum $5/mo usage") |
| Temporal Cloud, Pay-As-You-Go | **$0 base**, usage only | [V] [Temporal pricing](https://temporal.io/pricing) |
| ECS Fargate worker: 1 task, ARM, 0.25 vCPU, 1 GB | about $8.50 | [S] us-east-1 Linux/ARM rates of $0.03238 per vCPU-hour and $0.00356 per GB-hour ([AWS Fargate pricing](https://aws.amazon.com/fargate/pricing/), via third-party tables). `ca-central-1` is likely a little higher |
| Public IPv4 for that task (no NAT gateway) | about $3.65 | [S] |
| RDS PostgreSQL `db.t4g.micro`, single-AZ | about $13 | [S] [Bytebase dbcost](https://www.bytebase.com/dbcost/rds/instance/db.t4g.micro/) lists Canada (Central) at about $13 a month on-demand. Multi-AZ is roughly double ([Spare Cores](https://sparecores.com/database/aws/db.t4g.micro)) |
| RDS storage, 20 GB gp3 | about $2.50 | [S] |
| Twilio local number | $1.15 | [V] [Twilio Canada SMS pricing](https://www.twilio.com/en-us/sms/pricing/ca), "current as of October 2026" |
| **Total** | **about $34 a month** | [I] |

Temporal Cloud gives new accounts **$150 in credits for 90 days** [V].

## What grows with use

| Item | Rate | Source |
| --- | --- | --- |
| Temporal actions | from **$50 per million** (Pay-As-You-Go); support is 10% of usage | [V] |
| Temporal storage | $0.042 per GB-hour active, $0.00105 per GB-hour retained | [V] |
| Durable Objects | 1M requests and 400,000 GB-s a month included, then $0.15 per million requests and $12.50 per million GB-s; SQLite storage 5 GB-month included, then $0.20 per GB-month | [V] |
| SMS in Canada | $0.0083 per segment (local and toll-free alike), plus a carrier fee of $0.0064–$0.0087 per SMS (Bell $0.0087, Rogers $0.0084, Telus $0.0073) | [V] |
| Toll-free number instead of local | $2.15 a month | [V] |
| Claude | Per token; depends on the model and prompt size ([0007](../docs/decisions/0007-agent-claude-with-tools.md), open) | — |

**Estimate [I]:** one pass's whole life (send, wait, reminder, follow-up, a few signals) is on the order of 20–50 Temporal actions. 1,000 passes a month is about 50,000 actions, or roughly $2.50. At v1 scale, **texts and Claude cost far more than Temporal**. A text costs about 1.5–1.7¢ each way.

## What this changes

- **0009:** the claim, made in conversation, that Temporal Cloud has a monthly minimum of about $100 was wrong. Pay-As-You-Go has **no base fee** [V]. The Business plan, at $500 a month, isn't needed.
- The fixed cost of the stack before any users is about **$34 a month**, mostly RDS and Fargate.

## Fed into

[0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0015](../docs/decisions/0015-environments.md).
