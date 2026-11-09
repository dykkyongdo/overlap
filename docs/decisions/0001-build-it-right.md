# 0001 Build it right, ship later

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Treat overlap as a real product meant to grow to all of North America. Settle purpose, product design, architecture and infrastructure, and write them down, before building features. Build only what an Accepted decision covers.

## Why it matters

This sets the order of work and what "done" means. The MVP was built for speed: one Vercel app, schema created at startup, one daily job, no migrations. Growing from that one patch at a time would mean rewriting the base under live users.

## Options considered

- **Build it right, ship later** (chosen). Slower to first user. The base (data model, agent, workflows, infra) is designed for where the product is going.
- **Startup, users as soon as possible.** Run the current MVP in a Vancouver pilot now and design only what blocks launch. Fastest learning, but the most rework later.
- **Portfolio or learning project.** Optimise for engineering to show, with real users optional. Rejected: overlap is meant to have users.

## Evidence

- The user's choice in the design session on 2026-11-09.
- The MVP's own limits are written up in [design 0000](../design/0000-mvp.md), "Scaling: what breaks first". [I]

## Consequences

- Work goes in this order: purpose, product, architecture, infra, then build plans in `docs/design/`, then code.
- Every non-trivial choice gets a numbered decision file ([0012](0012-how-we-track-work.md)).
- The Vercel MVP stays deployed as a reference and demo, but no new features go into it.
