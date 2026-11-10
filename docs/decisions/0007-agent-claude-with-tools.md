# 0007 The agent: Claude with tools, the server checks every call

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** The two-way agent ([0004](0004-two-way-agent.md)) is Claude running a short tool loop, for example `search_plans`, `find_people`, `draft_plan`, `update_preferences`, `queue_pass` and `reply`. The server checks every tool call against the rules before anything is written or sent. The model can propose, but it can never send a pass on its own or break a rule.

## Why it matters

Free-text messages can ask for anything. A fixed intent list means new code for every new ability; tools mean a new ability is a new tool. Keeping the rules in server code, not in the prompt, keeps "fit, not facts" and the weekly limit safe even when the model is wrong.

## Options considered

- **Claude with tools, rules in the server** (chosen).
- **Intent classifier with fixed handlers** (the MVP). Claude picks one intent and code handles it. Predictable and cheap, but it can't grow without new code.

## Evidence

- The MVP's fixed-schema matching call, which checks ids and drops unknown ones ([design 0000](../design/0000-mvp.md), Matching), already uses the "model proposes, server checks" pattern. [I]

## Consequences

- Tool inputs and outputs have typed schemas, and the server validates them.
- `queue_pass` only queues for approval during the pilot ([earlier decision](README.md#earlier-decisions-mvp): a person approves every pass).
- The tool loop runs inside the member's Durable Object, and anything slow is handed to a workflow ([0008](0008-platform-cloudflare-and-temporal.md)).
- The model is Claude Opus 5.5 at low effort ([0019](0019-agent-model.md)). Cost limits per member, and evals and traces for agent replies, are decided in [0026](0026-evals-and-cost-cap.md).
