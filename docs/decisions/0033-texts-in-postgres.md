# 0033 Texts in and out live in Postgres `messages`; the Durable Object keeps the agent's own state

- **Status:** Proposed
- **Date:** 2026-11-13
- **Decision:** Every text a member sends or receives is one row in Postgres `messages`, the store the workflows and the webhook already write to. The member's agent reads its recent texts from there. The member's Durable Object keeps only the agent's own state: the profile summary, the inbox of texts not yet read, and the month's token usage. This amends the first bullet and the last line of the first consequence of [0010](0010-storage-hybrid.md) ("their conversation" and "The conversation never goes to Postgres"); the rest of 0010 stands.

## Why it matters

Texts were already in Postgres before this was written down. M2's workflows save every offer, reminder and "How was it?" to `messages`, because each send needs an idempotency key that one table can keep unique, and M3's webhook saves each inbound text there for the same reason. M4's agent needs both sides of the conversation, so keeping a second copy in the Durable Object would mean writing every workflow text twice and keeping the copies in step ([design 0001](../design/0001-ask-get-a-pass-go.md), section 6).

## Options considered

- **Texts in Postgres, agent state in the Durable Object** (proposed). One copy of every text; the workflows, the agent and a future admin inbox read the same rows. The cost: members' words sit in Postgres, so matching, metrics and the admin must be kept from reading `messages` for anything but that member's own conversation and a person's review.
- **Keep 0010 as written.** The conversation lives only in the Durable Object. The workflows would have to hand every text they send to the member's object over HTTP, the idempotency key would need a home of its own, and the admin couldn't read a held reply or a report's texts without asking each object.

## Evidence

- `messages` already holds inbound bodies (`saveInbound` in `packages/agent/src/db.ts`) and every workflow text (`packages/workers/src/activities.ts`). [V]
- Postgres is in `ca-central-1` and the Durable Objects are in the `us` jurisdiction ([0010](0010-storage-hybrid.md)), so this moves members' words into Canada, not out of it. [V]

## Consequences

- Update `docs/architecture.md` ("Where data lives" and the member agent row) once Accepted.
- Matching keeps reading only `people.about`, never `messages`.
- Deleting a member deletes their `messages` rows with their other Postgres rows ([0021](0021-member-deletion.md)).
