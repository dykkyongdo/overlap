# 0008 Platform: Cloudflare and Temporal

- **Status:** Accepted
- **Date:** 2026-11-09
- **Decision:** Move off Vercel.
  - **Cloudflare** runs the web app (Next.js through the OpenNext adapter), the Twilio webhook, and a **Durable Object per member**. Each member's Durable Object is their agent: it handles their texts one at a time, keeps their conversation and memory, and runs the tool loop.
  - **Temporal** runs everything that waits: a pass's life (send, wait for an answer, remind the day before, ask the day after), introductions, scheduled matching and clean-up.
  - Cloudflare Workflows isn't used.

## Why it matters

The MVP did its background work as "answer Twilio, then work, no retry" plus one daily cron. A two-way agent and multi-day pass lifecycles need work that retries, survives crashes and can sleep for days, plus per-member ordering, so that two texts arriving together can't race.

## Options considered

- **Cloudflare and Temporal** (chosen). A Durable Object per member gives ordering and state for each person's agent. Temporal gives the strongest durable execution. Costs: three platforms to run, Next.js through OpenNext rather than native, and Temporal needs its own worker host ([0009](0009-temporal-cloud-and-fargate.md)).
- **Stay on Vercel with Vercel Workflow or Queues.** The least change, but no per-member stateful object.
- **Cloudflare alone** (Workers, Workflows, Queues, Durable Objects). One platform, with less mature durable execution than Temporal.
- **Vercel and Temporal.** Strong durability, but no per-member object.
- **A Postgres job table with a cron.** No vendor, but you write the retries yourself, and a 1-minute cron needs Vercel Pro.
- **Inngest.** Hosted durable functions, and one more vendor.

## Evidence

- A Cloudflare Worker can start, signal and cancel Temporal Cloud workflows over Temporal's HTTP API, because `@temporalio/client` doesn't run on Workers. See [sdk-typescript #1915](https://github.com/temporalio/sdk-typescript/issues/1915). [S]
- OpenNext supports every Next.js 16 release, including App Router, PPR and `'use cache'`, but **not Node middleware**. Next.js 16's Proxy always runs on Node, so `packages/web` can't have a `proxy.ts` ([research 04](../../research/04-opennext-next16.md)). [V]

## Consequences

- Vercel-specific pieces (`vercel.json` crons, the Neon integration) go away. The Vercel MVP stays up as a reference until the new stack serves traffic.
- Durable Objects (SQLite) also run on the Free plan; Workers Paid ($5 a month minimum) is for production limits and usage ([research 02](../../research/02-costs.md)). [V]
- The Durable Object signals Temporal through the HTTP API, and workers call back into the Durable Object over HTTP, with a shared secret.
- Infrastructure as code has to cover Cloudflare, AWS and Temporal (open).
