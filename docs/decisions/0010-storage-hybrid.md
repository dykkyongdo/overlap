# 0010 Storage: Durable Object SQLite per member, plus Postgres on RDS

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:**
  - **A member's Durable Object SQLite** holds what only their agent needs: their conversation, the agent's memory and their own words in full.
  - **Postgres on AWS RDS** in `ca-central-1` is the shared system of record: the people index (a searchable summary of each member), plans, groups, passes, intros, blocks, reports and metrics. Cloudflare reaches it through Hyperdrive, and Temporal workers connect directly.

## Why it matters

Matching, the admin, the inbox and the came-back number all ask questions across many members. One database per member can't answer them. Meanwhile, a member's conversation is private, large and only ever read by their own agent.

## Options considered

- **Hybrid** (chosen). Cross-member queries run in SQL in one place; private state sits next to each agent; shared data stays in Canada.
- **Durable Object SQLite only, one per member** (the user's first proposal). Instant per-member reads and deletion in one call. But matching would have to visit every member's object, and Temporal workers on AWS can't open a Durable Object's SQLite.
- **All Durable Objects, with a City Durable Object holding plans, passes and the matching index.** Fully Cloudflare-native. But cross-city admin and metrics need fan-out, Temporal reaches data only through Worker APIs, and data may not stay in Canada.
- **Neon Postgres directly** (the MVP's plan). Managed and serverless, but no Canadian region. [S]
- **Cloudflare D1.** SQLite, with no pooling needed, but it means leaving Postgres and the existing SQL.

## Evidence

- Durable Objects offer EU and FedRAMP jurisdictions and location hints, but no Canadian jurisdiction. [S] Re-check.
- Each SQLite-backed Durable Object can store up to 10 GB. [S] Re-check.

## Consequences

- Two stores to keep in step. The people index in Postgres is written from the member's Durable Object when their preferences change. The conversation never goes to Postgres.
- Deleting a member means deleting their Durable Object and their Postgres rows.
- Open: whether storing Durable Object data outside Canada is acceptable under PIPEDA and BC PIPA. If not, private state moves into RDS.
- RDS needs backups, a maintenance window and a connection limit sized for Hyperdrive and the workers.
