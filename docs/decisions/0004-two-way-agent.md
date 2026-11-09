# 0004 A two-way agent

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Members can text overlap at any time, in their own words, to ask for something ("anyone up for tennis Saturday?"), offer free time ("I'm free this weekend"), host ("I want to host a hike") or change what they hear about ("less running stuff"). overlap answers, works on it, and comes back with a pass.

## Why it matters

This is the difference between an agent and a notification service. It changes the texting flow from "push a pass, read IN or PASS" to a conversation per member, which in turn needs per-member state, ordering and memory ([0008](0008-platform-cloudflare-and-temporal.md)).

## Options considered

- **Two-way agent** (chosen). Feels like an agent, and members can pull as well as receive. Costs more (a Claude call per message) and is less predictable.
- **Push only.** overlap texts when something fits, and replies are limited to IN, PASS and feedback. Simpler and cheaper, but passive.

## Evidence

- The user's choice on 2026-11-09.

## Consequences

- Every message from a member can start work that takes minutes or days. That's handled by durable workflows ([0008](0008-platform-cloudflare-and-temporal.md)).
- The rules don't change. Fit, not facts; at most 2 passes in 7 days; and a person approves every outgoing pass during the pilot. The agent can suggest, but the server enforces ([0007](0007-agent-claude-with-tools.md)).
- Fast-path words (IN, PASS, STOP, 1/2/3) still skip the model, which saves cost and keeps carrier keywords exact.
