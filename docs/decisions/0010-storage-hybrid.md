# 0010 Storage: Durable Object SQLite per member, plus Postgres on RDS

- **Status:** Accepted; amended by [0033](0033-texts-live-in-postgres.md) (texts live in Postgres `messages`); region amended by [0034](0034-aws-region-us-west-2.md) (`us-west-2`, not `ca-central-1`)
- **Date:** 2026-11-09
- **Amended 2026-11-19 by [0034](0034-aws-region-us-west-2.md):** read every `ca-central-1` below as `us-west-2` (Oregon), and "in Canada" as "in the US". The rest stands.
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

- Durable Object jurisdictions are `eu`, `us` and `fedramp`; the North American location hints are `wnam` and `enam`. There's no Canadian option ([research 03](../../research/03-data-residency.md), [Cloudflare docs](https://developers.cloudflare.com/durable-objects/reference/data-location/)). [V]
- PIPEDA doesn't prohibit storing personal information with a service provider outside Canada, and doesn't require separate consent. overlap stays accountable and must say so in its privacy policy ([research 03](../../research/03-data-residency.md)). [S]
- BC PIPA doesn't restrict storage outside Canada: the words "outside Canada" aren't in the Act, and the commissioner wrote that "Unlike FIPPA, PIPA does not restrict storage and access to personal information outside of Canada." It expects notice and reasonable security (s. 34) ([research 07](../../research/07-bc-pipa-and-storage-limits.md), [13](../../research/13-open-questions-checked.md)). [V] Pending amendments weren't checked. [?]
- The storage limit is 10 GB per SQLite-backed Durable Object on Workers Paid ([research 07](../../research/07-bc-pipa-and-storage-limits.md)). [S]

## Consequences

- Two stores to keep in step. The people index in Postgres is written from the member's Durable Object when their preferences change. ~~The conversation never goes to Postgres.~~ Amended by [0033](0033-texts-live-in-postgres.md): every text is a row in Postgres `messages`.
- Deleting a member means deleting their Durable Object and their Postgres rows.
- Member Durable Objects are the only part of the stack outside Canada. Use the `us` jurisdiction, so the location is known and can be stated in the privacy policy, and add that to the privacy page. BC PIPA allows it (see Evidence); open only for a lawyer's read before launch. If that rules it out, private state moves into RDS ([research 03](../../research/03-data-residency.md) lists the options).
- RDS needs backups, a maintenance window and a connection limit sized for Hyperdrive and the workers.
