# 0020 Replies: apply the clear ones, review the rest

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** During the pilot:
  - **Applied right away:** clear intents from a member, about themselves, such as "yes I'm in", "can't make it" or "less running stuff". The agent answers at once.
  - **Waits in the admin inbox,** with the agent's summary and a drafted reply: anything unclear or sensitive, anything about another person, and every report.
  - **Always approved by a person before sending:** outgoing passes and introductions (as in the earlier decision that a person approves every pass).

## Why it matters

A two-way agent ([0004](0004-two-way-agent.md)) is only useful if it answers quickly. Reviewing every reply would leave members waiting for hours.

## Options considered

- **Apply clear replies, review the rest** (chosen).
- **Review every reply.** Safest, but slow, and it undercuts the two-way agent.

## Evidence

- The MVP already applies a clear intent unless Claude says a person should read it ([design 0000](../design/0000-mvp.md), Texting). [I]

## Consequences

- The agent's reply tool has a `needs_review` flag. The server forces it on when the text mentions another member, is a report, or is low-confidence.
- What counts as "clear" is checked by the eval set ([0019](0019-agent-model.md)).
- Moving to automatic sending of passes still needs its own decision.
