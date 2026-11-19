# 0033 Texts in and out live in Postgres; the member's Durable Object keeps the agent's own state

- **Status:** Accepted (2026-11-18); region amended by [0034](0034-aws-region-us-west-2.md) (Postgres is in `us-west-2`)
- **Date:** 2026-11-13
- **Decision:** Every text to and from a member is a row in Postgres `messages`, and the agent reads its recent texts from there. A member's Durable Object keeps only what the agent alone uses: the profile summary, the inbox that orders their texts into turns, and the token counts for the cost cap. This amends [0010](0010-storage-hybrid.md), which put "their conversation" in the Durable Object and said "the conversation never goes to Postgres". The rest of 0010 stands.

## Why it matters

The conversation already has two writers that aren't the agent: the webhook saves each inbound text as it arrives (M3), and the workflows on AWS save every offer, reminder and "How was it?" they send (M2). Temporal workers can't write to a Durable Object's SQLite (0010's own reason for the hybrid), so a copy in the Durable Object would need every workflow text handed back to it, and the two copies could disagree. People also need to read conversations across members: a held reply, a safety report, a member over the cost cap all wait for a person who reads what was said ([0020](0020-reply-handling.md), [0026](0026-evals-and-cost-cap.md), [0029](0029-weekly-rhythm-and-plan-approval.md)).

## Options considered

- **Texts in Postgres, agent state in the Durable Object** (chosen). One copy of each text, written by whoever sends or receives it, readable by the admin. It's what the code does today.
- **Keep 0010 as written.** The conversation moves into the Durable Object; workflows would hand each text they send to the member's object through a Worker endpoint, and the admin would read each member's object to show a conversation. More moving parts for the same texts.
- **Both.** Postgres for the admin, a copy in the Durable Object for the agent. Two copies to keep in step, for a read that Postgres already answers in one query.

## Evidence

- The webhook saves inbound texts with their bodies in `messages` (`packages/agent/src/db.ts`, `saveInbound`), since M3. [V]
- The workflows save outbound texts in `messages` with an idempotency key (`packages/workers/src/activities.ts`), since M2. [V]
- The agent reads its last 10 texts from `messages`, leaving out held replies and this turn's own texts (`recentMessages` in `packages/agent/src/db.ts`), since M4 ([design 0001](../design/0001-ask-get-a-pass-go.md), section 6). [V]
- Postgres is in `ca-central-1` and the Durable Objects are in the `us` jurisdiction (0010), so this keeps more of a member's words in Canada, not fewer. [I] Since [0034](0034-aws-region-us-west-2.md) Postgres is in `us-west-2` too, so this reason no longer holds; the others do.

## Consequences

- When this is accepted, 0010 is marked "Partly superseded by 0033" on its conversation line, and `docs/architecture.md` ("Where data lives" and the member agent row) says texts are in Postgres.
- Matching still never reads `messages`; it reads the people index, as 0010 says. Only the member's own agent and a person at overlap read their texts.
- **Open: what deletion does to their texts.** [0021](0021-member-deletion.md) keeps a deleted member's texts in `messages`, unlinked (`on delete set null`), but each row still has their phone number and body. When 0021 was written the full conversation was meant to be in the Durable Object and deleted with it; under this decision it would stay in Postgres. To settle before the first real member: delete the rows, or keep them with the phone and body cleared.
- The Durable Object's inbox keeps each text's body after its turn. It's a queue, not the record, so read rows can be trimmed; nothing trims them yet.
