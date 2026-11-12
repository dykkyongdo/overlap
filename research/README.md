# Research log

Notes behind overlap's decisions: what we looked at, and when. This is background, not the source of truth. Decisions live in [`../docs/decisions/`](../docs/decisions/) and the system in [`../docs/architecture.md`](../docs/architecture.md). Notes can go stale, so each decision copies the evidence it relies on.

Name notes `NN-slug.md`, or group them in a folder per topic. Evidence labels: **[V]** verified at the source, **[S]** secondhand, **[I]** inferred, **[?]** unverified. Screenshots and recordings stay local; only text notes are committed.

| # | Note | Date | Question | Fed into |
| --- | --- | --- | --- | --- |
| 01 | [Deploy pipeline for Cloudflare, Temporal and Fargate](01-deploy-pipeline.md) | 2026-11-09 | How to run CI, previews and deploys on this stack, and the rules around them | [0013](../docs/decisions/0013-ci-cd-workflows.md) |
| 02 | [What the v1 stack costs each month](02-costs.md) | 2026-11-09 | Fixed and usage costs: Cloudflare, Temporal Cloud, Fargate, RDS, Twilio | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0015](../docs/decisions/0015-environments.md) |
| 03 | [Where data can live](03-data-residency.md) | 2026-11-09 | Can each piece stay in Canada; PIPEDA and BC PIPA on storing data outside Canada | [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0010](../docs/decisions/0010-storage-hybrid.md) |
| 04 | [Next.js 16 on Cloudflare through OpenNext](04-opennext-next16.md) | 2026-11-09 | Does OpenNext run Next.js 16 and the MVP's features | [0008](../docs/decisions/0008-platform-cloudflare-and-temporal.md), [0016](../docs/decisions/0016-packages-split.md) |
| 05 | [What agents can book and pay for](05-agents-booking-and-payments.md) | 2026-11-09 | Can the agent find, book and pay for plans in Canada today; what to build now so payments fit in later | [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) |
| 06 | [Texting members in Canada: CASL, number types, RCS](06-sms-in-canada.md) | 2026-11-10 | What CASL requires in each text; local, toll-free or short code; is RCS ready | [0005](../docs/decisions/0005-channel-sms-and-web.md), [0023](../docs/decisions/0023-texting-in-canada.md), [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| 07 | [BC PIPA on storing data outside Canada, and the Durable Object size limit](07-bc-pipa-and-storage-limits.md) | 2026-11-10 | Can member data live in the US under BC PIPA; how big can a Durable Object get | [0010](../docs/decisions/0010-storage-hybrid.md) |
| 08 | [How friend-meeting products handle safety](08-friend-apps-and-safety.md) | 2026-11-10 | What Bumble BFF, Timeleft and 222 do to keep strangers safe, and what to copy | [0018](../docs/decisions/0018-safety-before-launch.md), [0024](../docs/decisions/0024-introductions-both-say-yes.md), [0002](../docs/decisions/0002-audience-and-v1-scope.md) |
| 09 | [Where Vancouver events can come from](09-event-sources-vancouver.md) | 2026-11-10 | Event APIs and feeds for Vancouver, and what their terms allow | [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) |
| 10 | [How friendships form, who is lonely, and who else is building this](10-friendship-loneliness-and-landscape.md) | 2026-11-10 | What turns strangers into friends; loneliness in Vancouver and Canada; similar products | [0002](../docs/decisions/0002-audience-and-v1-scope.md), [0025](../docs/decisions/0025-the-number-that-matters.md), [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| 11 | [Building the agent and workflows: what to watch for](11-building-the-agent.md) | 2026-11-10 | What in Claude's API, Durable Objects, Temporal and Twilio changes how M3–M6 are built | [design 0001](../docs/design/0001-ask-get-a-pass-go.md), [0007](../docs/decisions/0007-agent-claude-with-tools.md), [0019](../docs/decisions/0019-agent-model.md), [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), [0026](../docs/decisions/0026-evals-and-cost-cap.md) |
| 12 | [Product mechanics: no-shows, introductions, the first week](12-product-mechanics.md) | 2026-11-10 | What outside evidence says about a yes turning into showing up, introducing strangers, and the first texts | [design 0001](../docs/design/0001-ask-get-a-pass-go.md), [0002](../docs/decisions/0002-audience-and-v1-scope.md), [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), [0024](../docs/decisions/0024-introductions-both-say-yes.md), [0025](../docs/decisions/0025-the-number-that-matters.md) |
| 13 | [Open questions checked at the source](13-open-questions-checked.md) | 2026-11-10 | Temporal Cloud over HTTP, CASL's text, Ticketmaster's terms, Twilio idempotency, BC PIPA's statute, exact prices | [design 0001](../docs/design/0001-ask-get-a-pass-go.md), [0005](../docs/decisions/0005-channel-sms-and-web.md), [0009](../docs/decisions/0009-temporal-cloud-and-fargate.md), [0010](../docs/decisions/0010-storage-hybrid.md), [0021](../docs/decisions/0021-member-deletion.md), [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), [0023](../docs/decisions/0023-texting-in-canada.md) |
| 14 | [How Instinct and Ditto are designed](14-instinct-and-ditto.md) | 2026-11-10 | How two personal-agent products work, and what overlap should copy or avoid | [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), [0018](../docs/decisions/0018-safety-before-launch.md), [0023](../docs/decisions/0023-texting-in-canada.md), [0024](../docs/decisions/0024-introductions-both-say-yes.md), [0025](../docs/decisions/0025-the-number-that-matters.md), [0026](../docs/decisions/0026-evals-and-cost-cap.md), [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| 15 | [A review of the product: what to change before the pilot](15-product-review.md) | 2026-11-11 | What puts overlap at risk, read against the decisions, the code and the landscape; what should change | [0028](../docs/decisions/0028-pilot-gate-and-order-of-v1.md), [0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md), [0030](../docs/decisions/0030-sensitive-words-and-hard-limits.md), [0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md), [0021](../docs/decisions/0021-member-deletion.md), [0023](../docs/decisions/0023-texting-in-canada.md), [0025](../docs/decisions/0025-the-number-that-matters.md), [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| 16 | [iMessage or RCS as the main channel](16-imessage-and-rcs.md) | 2026-11-12 | iMessage vendors, prices and ban risk, and how to avoid a ban; how Poke and Instinct do it; Apple Messages for Business; business RCS on Canadian iPhones; iPhone share in Canada | [0032](../docs/decisions/0032-imessage-first.md) (Proposed), [0005](../docs/decisions/0005-channel-sms-and-web.md) |

## To research

Open questions whose answers would firm up Accepted decisions that currently rest on [S] or [?] evidence:

| Question | For |
| --- | --- |
| BC PIPA: ask a lawyer; pending amendments unchecked (note 13 read the Act) | [0010](../docs/decisions/0010-storage-hybrid.md) |
| CRTC bulletin 2012-548 and the CASL FAQ, read at the source (blocked to our fetcher; note 06 has them [S]) | [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| Ticketmaster: does the "no revenue" clause stop a paid overlap from using Discovery (ask them) | [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) |
| RCS through Twilio in Canada: how a fallback SMS is billed (prices in note 13) | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| A phone test: one Twilio RCS pass to iPhone and Android on Bell, Rogers and TELUS; does the logo show and the link open (note 16) | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| Outbound iMessage quotes for Canadian numbers from Sendblue and Linq (note 16) | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| Temporal Cloud over HTTP: a curl against a real namespace (note 13 §1; fallback is a Postgres `signals` table) | [design 0001](../docs/design/0001-ask-get-a-pass-go.md) |
| Does STOP on a Canadian toll-free number block at the carrier, as on US ones (note 13 §4) | [0005](../docs/decisions/0005-channel-sms-and-web.md) |
| A spike: the MVP's `cacheComponents`, PPR and Server Actions on OpenNext | [0016](../docs/decisions/0016-packages-split.md) |
| Twilio's toll-free form, read in the console: is a business registration number needed, and what must the site show (note 15 has it [S]) | [0023](../docs/decisions/0023-texting-in-canada.md) |
| How the first 50 members in Vancouver are found | [0002](../docs/decisions/0002-audience-and-v1-scope.md) |
| A look test: the mockup shown to 3 to 5 people in the audience | [0027](../docs/decisions/0027-visual-direction.md) |
| How often phone numbers are reassigned in Canada | [0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md) |
| Is the name "overlap" free to use in Canada, and which domain | [0023](../docs/decisions/0023-texting-in-canada.md) |
| Anthropic's retention terms for members' texts | [0010](../docs/decisions/0010-storage-hybrid.md) |
| BC PIPA on sensitive categories and stated pairing limits | [0030](../docs/decisions/0030-sensitive-words-and-hard-limits.md) |
