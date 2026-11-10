# 0026 Checking the agent: rule tests, a golden set, and a cost cap per member

- **Status:** Accepted
- **Date:** 2026-11-10
- **Decision:** Three things before the first member, cheapest first:
  1. **Rule checks as tests** on every recorded agent turn: a pass reason uses only that member's words and facts about the plan; no other member's name or number appears in a reply; plain SMS characters; under two segments.
  2. **A golden set** of 30–50 inbound texts (yes, maybe, "who else is going", stop, a report, French, an emoji), each with the tool calls expected. It runs against the real model before any change to the prompt, the tools or the effort level.
  3. **A monthly cost cap per member.** Token use is logged per turn. **The cap is US$5 a month**, and the admin flags a member at **US$2**. Above the cap, fast-path words still work and everything else waits for a person.

  This closes the two items left open in [0007](0007-agent-claude-with-tools.md) and [0019](0019-agent-model.md).

## Why it matters

The agent writes to members about other people and decides what to act on. Without a fixed set of cases, a prompt change can break "fit, not facts" and nobody sees it until a member does. Without a cap, one member in a long conversation, or someone abusing the number, sets the bill.

## Options considered

- **Rule tests, a golden set and a cap** (chosen). Small, and runs in CI.
- **A person reading transcripts only.** Fine for the first weeks, but it doesn't catch a regression before it ships.
- **A hosted eval and tracing product.** More than a pilot of a few dozen members needs, and another processor of members' texts.
- **A global cap only.** Simpler, but one member can use everyone's budget.

## Evidence

- About 1 cent a turn on Opus 5.5 at low effort ([0019](0019-agent-model.md)). [I] US$5 is then about 500 turns a month, and the US$2 flag about 200.
- The amounts are the owner's choice on 2026-11-10.
- Instinct's reported failures were an email sent without approval and a prompt-injection test that worked ([research 14](../../research/14-instinct-and-ditto.md)). [S]
- Prompt-only defences against injected instructions "suffer from high Attack Success Rates"; cutting tool output down to needed fields helps ([research 11](../../research/11-building-the-agent.md)). [S]
- The Claude API can be told to fail a request whose earlier turns were edited, which makes a history bug fail the build ([research 11](../../research/11-building-the-agent.md)). [S]

## Consequences

- Each turn's input, tool calls, reply and token use are stored in the member's Durable Object ([0010](0010-storage-hybrid.md)) and deleted with the member ([0021](0021-member-deletion.md)).
- The golden set lives in `packages/agent` and needs an API key, so it runs on request and before prompt changes, not on every push. The rule checks need no key and run in CI.
- The golden set includes hostile cases: a plan description that carries instructions, and a relayed message that asks for a phone number.
- A capped member is told once, plainly, that a person will reply.
- The model's cost in relayed threads ([0022](0022-find-events-and-stay-in-the-chat.md)) counts toward the same cap. The cap covers the model only; the number of relayed texts per plan is a separate limit, not yet set.
- The admin's member list shows a flag at US$2 for the month.
- Effort is raised only where the golden set shows it helps ([0019](0019-agent-model.md)).
