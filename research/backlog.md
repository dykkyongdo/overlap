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

A fourth (logged 2026-12-02): venues paying for the people overlap brings, as 222 does ([note 19](19-meta-irl-and-hosting-models.md)). Parked when [0037](../docs/decisions/0037-hosting-overlap-runs-the-plan.md) was accepted.

## More languages

- **Park until:** after v1.
- **Logged:** 2026-11-11.

v1 is English only ([0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md)). French first, then the languages Vancouver's newcomers write in. A text in a non-Latin script fits 70 characters a segment, not 160, and the person approving has to be able to read it.

## More channels

- **Park until:** after v1.
- **Logged:** 2026-11-09.

iMessage, WhatsApp or a native app, behind the messaging layer ([0005](../docs/decisions/0005-channel-sms-and-web.md)).

## An admin inbox for what waits for a person

- **Park until:** the admin is built (after M5's approval endpoint).
- **Logged:** 2026-11-12, from the review of M4's cost cap.

Three things in M4 wait for a person but only reach a log line: replies held with `needs_review` (`messages.kind = 'reply_held'`), "felt unsafe" reports (`SAFETY:`), and members over the monthly cost cap, whose texts sit in `messages` (`COST:`). Decision 0026 also wants the member list to flag anyone past US$2 this month. One inbox page that lists all three, oldest first, covers them.
