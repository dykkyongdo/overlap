# Architecture

What overlap is and how it's built, at a glance. Each part links to the decision behind it; **if this page and a decision disagree, the decision wins.** Updated 2026-12-06.

overlap is an AI social agent you text ([0035](decisions/0035-an-ai-social-agent-asking-first.md)). Text it what you feel like doing, and it finds the thing. You sign up once and say what you're into in your own words; it also reaches out when a plan or a group in your city really fits, with a pass that says why. You reply IN or tap I'm in, and if you're new you can walk in with someone else who's new. The day after, it asks how it went, and every answer shapes the next match.

**Status.** An MVP is built and deployed as one Next.js app on Vercel ([design 0000](design/0000-mvp.md)); the MVP has no production database, and there are no users. Everything below is the target for v1. Of the target, the shared rules, the first migration, the pass and request workflows, the Twilio webhook and the member agent (its fast path for obvious replies, Claude's tool loop with the server's checks, the golden set and the cost cap) and the owner's approval endpoint are built, and the whole story of a pass runs in production ([design 0001](design/0001-ask-get-a-pass-go.md), M0 to M6): the agent Worker on Cloudflare, the workflows on Temporal Cloud with one worker on Fargate, and Postgres on RDS, deployed by `deploy.yml` and `workers-deploy.yml` since 2026-11-26. Safety before the first member is built and deployed on top of it, and the owner's two-phone run passed (reported 2026-12-02), shipping as v0.2.0 ([design 0004](design/0004-safety.md)): REPORT and BLOCK by text, blocks checked in SQL, an alert to the owner's phone for "felt unsafe", the web Worker (`packages/web`) with the owner's inbox, sign-up with the 18+ and consent boxes and the number confirmed by YES, and introductions that a person approves and both members say yes to. It texts only the numbers in `SEND_ONLY_TO`, today the owner's phone, from a local number on a Twilio trial account; there is no member yet. Finding is built on top of that and shipped as v0.3.0 ([design 0005](design/0005-finding.md)): sources (iCal feeds and the library's own feed) that a person approves once, a daily import on a Temporal Schedule, up to three options answered at once and picked by a digit, the owner's daily read of what went out, standing asks matched after each import, a reason that may use the last plan's answer, and a link a member can forward after a yes, on a page of the web Worker. Not built: hosting ([0037](decisions/0037-hosting-overlap-runs-the-plan.md); [design 0006](design/0006-hosting.md) is its proposed build plan), iMessage ([0032](decisions/0032-imessage-first.md)), the relayed thread and booking.

## 1. Purpose

**Why it exists.** Meeting new people is hard. The tools for it are either feeds to scroll (events apps, Meetup) or profiles to swipe (dating and friend apps). overlap does the searching for you: you text it what you feel like doing and it finds the thing, and it reaches out by itself only when something really fits. Saying yes takes one reply. Listing what's on is not the product: overlap sits on top of the listing platforms and picks one plan for one person, with a reason in their own words ([0035](decisions/0035-an-ai-social-agent-asking-first.md)).

**Who it's for** ([0002](decisions/0002-audience-and-v1-scope.md)). Anyone 18+ who wants new people and new experiences. People new to a city are the clearest case, but not the only one. "Something that fits" can be any of these:

| Kind | What it is | In v1 |
| --- | --- | --- |
| Events | One-off plans: a run, a games night, a talk | Yes |
| A friend to go with | Someone new to walk into an event with, so nobody arrives alone | Yes |
| Communities | Ongoing groups that meet again and again: a run club, a book club | Yes |
| Hosting | overlap runs small group plans itself and a member greets; plans members start come second ([0037](decisions/0037-hosting-overlap-runs-the-plan.md)) | Yes |
| Friend groups | Small groups the agent puts together from people who'd click | Yes |
| Friends | One-to-one introductions to people with real overlap | Yes |
| Dating | Possible later, and opt-in only. Not the main goal | No |

**The bar.** It has to be easy: no app to install, no profile to keep up, nothing to scroll. You hear from overlap only when it's worth it.

**Where it's going** ([0003](decisions/0003-canada-first.md)). v1 is Canada only, starting in Vancouver. After that come more cities, then the US and the rest of North America. Every person and plan has a city and a time zone, and nothing is tied to one city. The code switches on only what v1 needs.

**How it's being built** ([0001](decisions/0001-build-it-right.md)). Do it right, ship later: design, architecture and infrastructure come before features. Build only what an Accepted decision covers.

## 2. Product (v1)

**A two-way agent** ([0004](decisions/0004-two-way-agent.md)). overlap doesn't only send passes. Members can text it at any time, in their own words:

- "anyone up for tennis Saturday morning?" starts a search;
- "I'm free this weekend" offers free time;
- "I want to host a hike" starts a plan;
- "less running stuff please" changes what they hear about.

The agent answers, works on it and comes back with a pass.

**One pass for everything** ([0006](decisions/0006-one-pass-for-everything.md)). Every offer is a pass that points at a plan, a community or an introduction. Sending, answering, the weekly limit, reminders and the day-after question are written once for every kind. A community's sessions are plans that belong to it.

**Finding plans, and staying in the chat** ([0022](decisions/0022-find-events-and-stay-in-the-chat.md)). overlap searches outside listings as well as its own plans, starting with city and community feeds and organisers' calendars. When it finds a plan it also looks for another member to go with. After an introduction it keeps a relayed thread for that plan: each person texts only overlap, which passes messages on, runs a vote on time or place, and books free RSVPs. The thread closes the day after. Options sent in answer to a member's question don't count against the weekly limit.

**Asking comes first** ([0035](decisions/0035-an-ai-social-agent-asking-first.md)). The agent finds events on the listing platforms through what each allows: feeds, calendars an organiser connects, and Ticketmaster for concerts. No scraping, and a member is never asked to paste a link. A member can keep a standing ask ("tell me when there's a climbing night"): at most 3, with at most one text a week each. A reason may use the member's own answer about their last plan. A member who is going can forward a link that shows the plan's facts and how to join, never their reason or who else is in. An introduction is what overlap offers after a yes to a plan, not the headline.

**Hosting** ([0037](decisions/0037-hosting-overlap-runs-the-plan.md)). overlap runs plans itself at a public place a person picks. The day before, it asks one member who is going to arrive early and say hi; the morning of, it asks everyone "still in?" and calls the plan off under 3. Those who came are offered the next session first. A host, member or organiser, gets help writing the listing and a person approves it. Nobody is paid to host and no host pays.

**Channel** ([0005](decisions/0005-channel-sms-and-web.md), [0032](decisions/0032-imessage-first.md)). Texts plus web pages (the pass page, sign-up, hosting) in v1, with nothing to install. iMessage first where the member's phone has it, through a managed vendor still to be chosen, and only after the member texts first; SMS from the toll-free number for everyone else, with the same words. Today everything is SMS. Channels sit behind one messaging layer, so WhatsApp or a native app can be added later without changing product logic.

**Rules that hold everywhere.**

- **Fit, not facts:** no browsable profiles, and no member's number or words are ever shown to anyone else. A text never names anything sensitive a member said; the full reason is on the pass page ([0030](decisions/0030-sensitive-words-and-hard-limits.md)). A pass may show how many members are in, at 3 or more, never who ([0031](decisions/0031-pass-rules-tap-ignored-counts-english.md)). An offer of a plan's next session may say people from last time are invited, never who said yes ([0037](decisions/0037-hosting-overlap-runs-the-plan.md)).
- **Calm:** at most 2 unasked passes in any 7 days, sent on Tuesdays at about 6 pm ([0029](decisions/0029-weekly-rhythm-and-plan-approval.md)). Three ignored in a row pauses them ([0031](decisions/0031-pass-rules-tap-ignored-counts-english.md)). Texts only between 9 am and 9 pm local time.
- **Review:** a person approves every unasked pass and every introduction during the pilot. Options that answer a member's question or standing ask go out at once when a person has already approved the plan ([0029](decisions/0029-weekly-rhythm-and-plan-approval.md)) or its source: one named feed or calendar, approved once, with a person reading what went out once a day ([0036](decisions/0036-approve-a-source-for-asked-answers.md)). A plan someone types in is never a source. Texts between members in a relayed thread aren't approved one by one; the server checks each for numbers, addresses and outside links ([0022](decisions/0022-find-events-and-stay-in-the-chat.md)).
- **Texting in Canada** ([0023](decisions/0023-texting-in-canada.md)): a verified toll-free number; every pass names overlap and says how to stop; STOP and ARRET both work; consent is recorded at sign-up.
- **Safety** ([0018](decisions/0018-safety-before-launch.md)): 18+ at sign-up; REPORT and BLOCK by text; first meetings only in public places. In an introduction both people say yes before either learns the other's first name; a report separates the two at once, and any pause or removal is a person's decision ([0024](decisions/0024-introductions-both-say-yes.md)). Members can set hard limits (who they're paired with, distance, alcohol, cost), which matching checks in SQL ([0030](decisions/0030-sensitive-words-and-hard-limits.md)). "Felt unsafe" gets an instant fixed reply with the emergency number ([0029](decisions/0029-weekly-rhythm-and-plan-approval.md)).
- **Replies** ([0020](decisions/0020-reply-handling.md)): clear replies about yourself apply at once; anything unclear, sensitive or about someone else waits for a person.
- **The agent** runs on Claude Opus 5.5 at low effort ([0019](decisions/0019-agent-model.md)). Rule tests and a golden set of texts check it, and each member has a cost cap of US$5 a month ([0026](decisions/0026-evals-and-cost-cap.md)).
- **Deletion** ([0021](decisions/0021-member-deletion.md)): the profile, conversation and passes are deleted; texts are kept for 12 months with the phone number replaced by a hash.
- **Language** ([0031](decisions/0031-pass-rules-tap-ignored-counts-english.md)): English only in v1.

**Goals.**

- A member describes themselves once, then hears from overlap only when something really fits.
- Every pass says in one sentence why it fits, using only the member's own words and facts about the plan.
- Saying yes takes one reply or one tap.
- One number decides whether it works: the share of members whose second plan includes someone from their first, counted 30 days after a first plan ([0025](decisions/0025-the-number-that-matters.md)). A second plan after the first is the step before it.

**Non-goals for v1:** a feed, a map or a list to browse, public "interested" lists, likes, followers or open chat between members (a relayed thread is tied to one plan and ends with it); a native app; payments; fully automatic sending; the US and more than one city.

## 3. System

```mermaid
flowchart LR
  member["Member<br/>SMS and web"]
  twilio["Twilio"]
  subgraph cf["Cloudflare"]
    web["Workers: Next.js via OpenNext<br/>pages, admin, API"]
    hook["Agent Worker<br/>Twilio webhook, admin routes"]
    mdo["Member Durable Object<br/>one per person: agent,<br/>ordered texts, SQLite"]
    hyper["Hyperdrive"]
  end
  subgraph aws["AWS us-west-2"]
    workers["Temporal workers<br/>ECS Fargate"]
    rds[("RDS Postgres<br/>shared records")]
  end
  temporal["Temporal Cloud"]
  claude["Claude API"]
  member --> web
  member <--> twilio
  twilio --> hook --> mdo
  mdo --> claude
  web -->|service binding| hook
  hook --> hyper --> rds
  mdo --> hyper
  mdo -->|start / signal workflows| temporal
  temporal <--> workers
  workers --> rds
  workers --> claude
  workers -->|send texts| twilio
  workers -->|notify| mdo
```

| Part | Runs on | Does | Decision |
| --- | --- | --- | --- |
| Web app | Cloudflare Workers (Next.js via OpenNext) | Sign-up, pass pages, hosting form, admin. It holds no database connection: it calls the agent Worker's admin routes over a service binding ([design 0004](design/0004-safety.md), section 6) | [0008](decisions/0008-platform-cloudflare-and-temporal.md) |
| Twilio webhook | Cloudflare Worker (the agent Worker) | Checks the signature, hands the text to the member's Durable Object, answers Twilio at once. The same Worker serves the admin routes the web app calls, behind a bearer token | [0008](decisions/0008-platform-cloudflare-and-temporal.md) |
| Member agent | A Durable Object per person | Takes that person's texts in order through an inbox, one turn at a time, keeps the agent's own state in its own SQLite (its texts are in Postgres, [0033](decisions/0033-texts-live-in-postgres.md)), runs Claude with tools, and starts or signals workflows | [0007](decisions/0007-agent-claude-with-tools.md), [0008](decisions/0008-platform-cloudflare-and-temporal.md), [0033](decisions/0033-texts-live-in-postgres.md) |
| Workflows | Temporal Cloud, with one worker task on ECS Fargate (`us-west-2`, [0034](decisions/0034-aws-region-us-west-2.md)): an ARM64 image (`packages/workers/Dockerfile`) that connects with an API key over TLS and also runs the migrations as a one-off task ([0017](decisions/0017-migrations-dbmate.md)); Worker Versioning with Auto-Upgrade, so a deploy promotes the new build and waiting workflows move to it | Everything that waits: a pass's life (send, wait for an answer, remind the day before, ask the day after), introductions, scheduled matching, clean-up | [0009](decisions/0009-temporal-cloud-and-fargate.md) |
| Shared database | RDS Postgres (`us-west-2`) in a private subnet, reached from Cloudflare through Hyperdrive over Workers VPC: a Cloudflare Tunnel, with `cloudflared` as a second Fargate task | People index, plans, groups, passes, intros, blocks, reports, metrics | [0010](decisions/0010-storage-hybrid.md) |

The Workers and Durable Objects are run with Wrangler, Cloudflare's CLI: `wrangler dev` runs them locally, and `wrangler deploy` runs only from `deploy.yml` ([0013](decisions/0013-ci-cd-workflows.md), [0015](decisions/0015-environments.md)).

**How a text travels.**

1. Twilio sends the text to the webhook, which passes it to the member's Durable Object.
2. The Durable Object runs Claude with tools and answers quick questions directly.
3. Anything that waits (a search, a new plan, a pass) starts or signals a Temporal workflow.
4. The workflow writes to Postgres, queues passes for approval, and sends texts through Twilio when it's time.
5. The server checks every tool call against the rules before anything is written or sent.

**Where data lives** ([0010](decisions/0010-storage-hybrid.md)).

- **A member's Durable Object SQLite** holds only what their agent alone uses: the profile summary, the inbox that orders their texts into turns, and the token counts for the cost cap. Deleting a member deletes their object. Every text in and out is a row in Postgres `messages` ([0033](decisions/0033-texts-live-in-postgres.md)).
- **Postgres** holds anything shared or queried across members. Matching reads a searchable summary of each member, never their conversation.
- **Data residency:** everything is in the US: Postgres, the workers and Temporal's workflow history in Oregon (`us-west-2`, [0034](decisions/0034-aws-region-us-west-2.md)), and member Durable Objects in the `us` jurisdiction. The privacy policy says so. BC PIPA has no rule against it and expects notice and reasonable security; only a lawyer's read before launch is open ([research 13](../research/13-open-questions-checked.md)).

## 4. Repo and docs

| Topic | How | Decision |
| --- | --- | --- |
| Repo | `packages/` (code), `docs/`, `infra/`, `research/` | [0011](decisions/0011-repo-layout.md) |
| Packages | `web` (Next.js on Workers), `agent` (webhook + member Durable Objects), `workers` (Temporal on Fargate), `shared` (types, rules, words, schema); `app` is the MVP until it's replaced | [0016](decisions/0016-packages-split.md) |
| Docs and changes | Numbered decisions, design docs, dated incidents, research log; git history is the changelog | [0012](decisions/0012-how-we-track-work.md) |

## 5. Delivery and infrastructure

| Topic | How | Decision |
| --- | --- | --- |
| CI/CD | Checks on every PR; `deploy.yml` (the worker image once per commit, migrations from it, then Cloudflare), `preview.yml` (web only), `workers-deploy.yml` (after `deploy.yml`: Fargate + Temporal promotion), `infra-plan.yml` (read-only role, plan without refresh) | [0013](decisions/0013-ci-cd-workflows.md) |
| Infrastructure as code | Terraform for AWS, Cloudflare (the tunnel, the VPC Service) and Temporal Cloud; Hyperdrive made once with `wrangler hyperdrive create`, so its password stays out of state; state in S3 (`us-west-2`); applied by a person. The Worker and its Durable Objects come from `wrangler deploy` | [0014](decisions/0014-terraform.md) |
| Environments | Local, web previews, prod. Staging when there are users | [0015](decisions/0015-environments.md) |
| Secrets | AWS Secrets Manager is the source of truth; Cloudflare secrets are set from it | [0015](decisions/0015-environments.md) |
| Migrations | Numbered plain SQL with dbmate, run as a one-off ECS task before each rollout | [0017](decisions/0017-migrations-dbmate.md) |

## 6. Open

The open questions are listed in [`decisions/README.md`](decisions/README.md#open).
