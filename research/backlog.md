# Ideas backlog

Parked ideas. Nothing here is scheduled; each one says when to pick it up.

## Dating

- **Park until:** v1 has run and friend introductions are safe in practice.
- **Logged:** 2026-11-09.

Opt-in only, never the main goal ([0002](../docs/decisions/0002-audience-and-v1-scope.md)). It needs stronger identity checks and its own safety design.

## Agent-to-agent

- **Park until:** after v1.
- **Logged:** 2026-11-05 (from the MVP design).

The member's agent and a host's agent exchange short structured messages through overlap's server, never profiles or numbers. Later, outside personal agents could ask "which plans fit my person?" through an API or MCP server, and overlap answers with plans, never people. Full sketch in [design 0000](../docs/design/0000-mvp.md), "Next".

## Pricing

- **Park until:** the came-back number shows people return.
- **Logged:** 2026-10-13.

A fee per yes, or a membership. Which to test first is open.

A third thing to test with it (logged 2026-11-11): a small refundable deposit on a yes. Paid events lose about 17% of the people who said yes, free ones about 28% [S] ([note 12](12-product-mechanics.md)). It needs payments, so it waits with the rest.

## A group that meets for a run of weeks

- **Park until:** [0028](../docs/decisions/0028-pilot-gate-and-order-of-v1.md) is decided. If accepted, this is the first thing built after the pilot gate.
- **Logged:** 2026-11-11.

The same 4 to 6 members, 3 or 4 weeks running, at a public place overlap picks. Everyone present is a member, so a second plan with someone from the first happens by design ([note 15](15-product-review.md)). The earlier sketch of agent-started groups is in [design 0000](../docs/design/0000-mvp.md), "Next".

## More channels

- **Park until:** after v1.
- **Logged:** 2026-11-09.

iMessage, WhatsApp or a native app, behind the messaging layer ([0005](../docs/decisions/0005-channel-sms-and-web.md)).
