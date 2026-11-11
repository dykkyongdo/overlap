# 15 A review of the product: what to change before the pilot (November 2026)

- **Date:** 2026-11-11
- **Question:** Reading everything decided so far against the code and the outside landscape: what puts overlap at risk, and what should change?
- **Labels:** **[V]** read in the repo or at the source today; **[S]** secondhand, here mostly a search tool's summary of a page; **[I]** our inference; **[?]** open.
- **What was read:** `docs/architecture.md`, decisions 0001 to 0027, designs 0000 to 0003, notes 02, 08, 09, 10, 12 and 14, the backlog, `infra/SETUP.md`, and the code in `packages/shared`, `packages/workers` and `packages/agent`. Four web searches. Nothing was run.

## Short answer

The core calls are right: the number that matters ([0025](../docs/decisions/0025-the-number-that-matters.md)), both say yes ([0024](../docs/decisions/0024-introductions-both-say-yes.md)), fit not facts, and the server checking every tool call ([0007](../docs/decisions/0007-agent-claude-with-tools.md)). Three things put the product at risk, and none of them is code:

1. **Nothing says when the first real member arrives.**
2. **The number that matters needs density, and the plan spreads people thin.**
3. **The owner is in the path of everything.**

Money is not the constraint. The stack is about US$34 a month with no users [I] ([note 02](02-costs.md), a sum of [V] and [S] prices). An active member costs roughly US$1.50 a month [I]: 8 passes at up to 5 texts each at 1.6 cents is about 64 cents, and 20 conversation turns at 1 cent for the model plus two texts is about 84 cents. The owner's hours are the constraint.

## The three risks

### 1. No pilot gate

- v1 holds six kinds ([0002](../docs/decisions/0002-audience-and-v1-scope.md)), outside events, a relayed thread, browser booking and a calendar connector ([0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md)). [V]
- Designs exist for one member asking and getting a pass ([0001](../docs/design/0001-ask-get-a-pass-go.md)), for find, thread and book ([0002](../docs/design/0002-find-coordinate-book.md)), and for two rounds of the look ([0003](../docs/design/0003-member-journey.md)). Sign-up, the web app, the admin, communities, hosting and introductions have no build plan. No doc maps the six kinds to slices or says which slice lets a real member in. [V]
- The thread and the booking rest on "plans fall apart in the back-and-forth". 0022 labels that [I], not measured, and says the pilot's day-after answers can test it. [V]
- For an event with a fixed time and meeting point there is nothing to negotiate. The thread solves a problem that only introductions without a plan have. [I]

### 2. Density

0025's number is the share of members whose second plan includes someone from their first. Two members have to be at the same plan twice.

- 50 members who each say yes about once a week, spread over 20 plans, is 2 to 3 members per plan. Over 5 plans it is 10. [I], arithmetic.
- [Design 0002](../docs/design/0002-find-coordinate-book.md) M1 is done when "20 real Vancouver plans for the next two weeks" are in. `infra/SETUP.md` recommends the opposite: "Host a few simple, repeating plans yourself… Repeating plans are what the came-back number measures." [V]
- An outside event (a concert, a talk) holds one or two members among hundreds of people. A small group that overlap puts together is the only kind where everyone present is a member, so the number is reachable by design. [I]
- Hall's hours ([note 10](10-friendship-loneliness-and-landscape.md)) point the same way: one two-hour plan is about 4% of the way to a casual friend, and the same people meeting again is what counts. [V] there.

### 3. The owner's hours

During the pilot a person: approves every pass and introduction; reads unclear and sensitive replies ([0020](../docs/decisions/0020-reply-handling.md)); answers every report, "felt unsafe" the same day ([0024](../docs/decisions/0024-introductions-both-say-yes.md)); reads every open thread once a day ([design 0002](../docs/design/0002-find-coordinate-book.md) §5); and adds about 20 plans a week by hand (same design, §2). [V] No doc adds these up or says what a member hears while waiting. With approval in the path, "On it. I'll text you when I find something that fits." can be followed by many hours of silence. [I]

## The landscape, re-checked

- **[Note 10](10-friendship-loneliness-and-landscape.md) said no texting agent introduces strangers. That needs a correction.** Series, by two Yale students, makes "warm, double opt-in introductions" through an AI in iMessage, mostly for professional networking, with some use for friends and dating. It raised US$5.1M in April 2026 and names Boardy as a competitor. [S], a search summary of [TechCrunch](https://techcrunch.com/2026/04/24/two-college-kids-raise-a-5-1-million-pre-seed-to-build-an-ai-social-network-in-imessage/) and trade sites. It reports 82% 30-day retention, the company's own figure. overlap's gap is narrower than note 10 says: meeting in person, in one city, in groups, with a person checking.
- **Meeting the same people again is where the dinner products are weak, and where new ones aim.** Timeleft's own blog concedes there is no built-in reason to see the same people again; Threvi (a competitor's comparison page) sells groups of 4 to 6 that keep meeting; an app called Looped is named "Recurring Hangouts". [S], all marketing. No retention data for any of them was found. [?]
- **Toll-free verification changed this year.** Since 2026-02-17 Twilio requires a business registration number on new toll-free submissions, except from sole proprietorships; Canada's is the CRA Business Number. [S], a search summary of [Twilio's changelog](https://www.twilio.com/en-us/changelog/business-registration-numbers-required-for-toll-free-messaging-p) and [help article](https://support.twilio.com/hc/en-us/articles/38266268244507-Toll-Free-Verification-Policy-for-Collecting-Business-Registration-Number). One reseller's guide says the number is required from everyone. Not checked in Twilio's console. [?]

## Product mechanics

Recommended, cheapest first. Those with a decision number are drafted there; the rest are here until the owner wants them.

| # | Change | Why | Where |
| --- | --- | --- | --- |
| 1 | Name the pilot gate, and build the rest of v1 after it | Risk 1 | [0028](../docs/decisions/0028-pilot-gate-and-order-of-v1.md) |
| 2 | About 5 standing weekly plans in one part of the city, one of them for first-timers | Risk 2; [note 12](12-product-mechanics.md) wants the first pass within 48 hours, low-stakes, in a group | 0028 |
| 3 | Small groups overlap puts together (the same 4 to 6 people, 3 or 4 weeks running) before outside events and one-to-one | Risk 2; [note 08](08-friend-apps-and-safety.md) recommended groups first | 0028 |
| 4 | Unasked passes go out on one day a week | Flagged to test in [note 14](14-instinct-and-ditto.md). One approval sitting; matching per plan, so several members land in the same one | [0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md) |
| 5 | Approve the plan, not each asked-for option | Design 0002's story sends three options at once; 0022 says found plans go through "the same review by a person". The docs disagree [V] | 0029 |
| 6 | Sensitive words never appear in the text itself | A pass shows on a lock screen | [0030](../docs/decisions/0030-sensitive-words-and-hard-limits.md) |
| 7 | Hard limits (who they'll be paired with, distance, alcohol, cost) as server rules | No doc mentions pairing preferences, and one-to-one is open from day one [V] | 0030 |
| 8 | Three ignored passes: pause, and ask once | Calm; consent hygiene; the only guard against a recycled phone number receiving someone else's words. No such rule exists [V] | Not yet in a decision |
| 9 | Counts, never identities: "4 from overlap are in", only at 3 or more | Design 0000 lists "no who's going" as the cost of fit not facts. A count shares no member's facts [I]. Touches rule 1 | Not yet in a decision |
| 10 | Pin the number down: the denominator (members whose first plan was 30 or more days ago), the window (30 days), and how a non-answer to "how was it?" is counted. Set pilot thresholds before the pilot | 0025 defines none of them. SETUP's 40% target is for the earlier number [V] | Not yet in a decision |
| 11 | Say English only for v1 at sign-up, and have the agent answer in English | Many Vancouver newcomers write in other scripts [I]; see the `smsSafe` finding below | Not yet in a decision |
| 12 | Keep the reason when a member turns a pass down | The MVP stored `decline_reason`; the new `passes` table has no such column [V] | Not yet in a decision |
| 13 | A refundable deposit against no-shows | Paid events lose about 17% against 28% for free ones [S] (note 12) | [backlog](backlog.md#pricing) |

## Safety, privacy and the agent

- **"Felt unsafe" gets an instant fixed reply** with the emergency number, before any person reads it. One operator can't promise same-day at 2 am. [I] Drafted in 0029.
- **Deletion.** A phone number in kept texts is still personal information, so "unlinked" isn't anonymous. Recommended: replace it with a hash on deletion, keep a hash-only stop list so a deleted member is never texted again, and set a retention period. This answers an open question under [0021](../docs/decisions/0021-member-deletion.md). [I]; for the lawyer's session below.
- **Pass links** should stop showing the reason once the plan is over. Drafted in 0030.
- **Check a reason against the member's own texts, word for word, not the rewritten summary.** Design 0001's memory is a summary the model rewrites. A made-up fact can enter the summary and then pass the "only their own words" check, because the check reads the summary. Store each fact with the message it came from. [I]
- **Force review by rule.** Design 0001 lets the model set `needs_review`, and says it is "forced on for anything about another person" without saying how. A rule that needs no model: any reply in a turn whose tool results held another member's data. [I]
- **A stop-everything switch** for outgoing texts, checked in the one place texts are sent, and **a daily digest** to the owner (approvals waiting, reports, failed sends). Neither is in any doc. [V]
- **If the Cloud half of M3's HTTP spike fails** (the local half passed on 2026-11-11, [note 13](13-open-questions-checked.md) §1), there is a third fallback beyond the two in design 0001 §9: run the member's agent in the Fargate worker on Postgres. Added there.
- **Not checked:** Anthropic's retention terms for members' texts [?]; a line-type lookup to turn away VoIP numbers at sign-up, and its price [?].

## What the code does today

All [V], read on 2026-11-11 at commit `aedf62f`. The owner writes the code, so each is a finding with the test to write first, not a patch.

| # | Where | What's wrong | The test |
| --- | --- | --- | --- |
| 1 | `packages/workers/src/workflows.ts`, the end of `request()` | "Nothing came up…" is sent the moment a request expires, with no texting-hours check. A request that expires at midnight texts at midnight (rule 7) | A request expiring at 23:00 local: the `request_expired` text is logged at 9 am the next day, in test-server time |
| 2 | `packages/shared/src/copy.ts`, `smsSafe` | It deletes every character outside its list: `ê`, `ç`, `ô`, every non-Latin script, and emoji. "Crêperie" becomes "Crperie", and an emoji-only message becomes empty | `smsSafe("Crêperie")` is `"Creperie"`; a text that comes out empty is never sent |
| 3 | `packages/workers/src/activities.ts`, `canSend` | The weekly limit counts every sent pass. 0022 says asked-for passes don't count. `passes` has no column saying which it was | Two asked-for passes sent this week: an unasked third is still allowed |
| 4 | `activities.ts` and `packages/shared/src/rules.ts` | Nothing reads `plans.capacity`, when a pass is queued or when a member says yes. This is the concrete case for a Temporal Update ("sorry, it's full"), which design 0001 §5 left for M3 | A plan with capacity 1 and two yeses: the second is told it's full |
| 5 | `workflows.ts`, the `answer` handler | The first answer wins, so a member who said yes can't drop out. 0025 needs that, so a partner hears at once | Yes, then "can't make it": the pass ends as withdrawn and no reminder is sent |
| 6 | `copy.ts`, `passOffer` | No length guard on real titles and venues. The test checks one sample | A 90-character title still yields at most two segments |
| 7 | Smaller | `copy.ts`'s header comment says how to stop is said once, against [0023](../docs/decisions/0023-texting-in-canada.md); cities are compared as exact strings; inbound texts will need de-duplicating by Twilio's message id in M3 | |

## Docs that disagree

- Design 0001 §6: the tool table's cells were shifted, so `queue_pass` had no "server checks" cell and `keep_looking` carried its checks. Fixed with this note.
- Design 0002's story sends options at once; 0022 says found plans get the same review. Open until 0029 is decided.
- Note 10's "no texting agent was found". Corrected with this note.
- No roadmap from the six kinds to slices and versions. 0028 proposes the order.

## Lead time that isn't code

- **Which legal form overlap takes** comes before the toll-free number (above), and the number takes 2 to 3 weeks to verify [S] ([0023](../docs/decisions/0023-texting-in-canada.md)).
- A mailing address, a domain, and a check that the name "overlap" is free to use in Canada. [?]
- One lawyer's session for the three open legal questions: member data stored in the US, the stop line on replies, and deletion.
- How the first 50 members are found. No doc covers it. [V]

## Process

27 decisions, 14 research notes and 4 designs sit next to about 1,600 lines of code, and `packages/agent`'s entry file is two lines. [V] A suggestion, not a rule: no new design doc until M3 to M5 of design 0001 are built, except the pilot gate.

## Still open

- Retention for products that reconvene the same group: none published. [?]
- Twilio's toll-free form, read in the console, and whether a sole proprietor needs a registered business name. [?]
- Whether BC PIPA treats a stated pairing limit or a sensitive reason differently from other personal information. [?]
- Whether a count ("4 are in") fits rule 1. The owner's call.

## Decided on 2026-11-11

The owner went through the list the same day. This note keeps what was recommended; the decisions hold what was chosen.

| Recommendation | Outcome |
| --- | --- |
| 1, 2, 3: the pilot gate, standing plans, small groups first | **Rejected** ([0028](../docs/decisions/0028-pilot-gate-and-order-of-v1.md)). All of v1 is built before the first member. Standing plans are parked in the [backlog](backlog.md) |
| 4, 5: a weekly send day, approve the plan | **Accepted** ([0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md)): Tuesday at about 6 pm, with an exception for a plan that would be missed |
| 6, 7: sensitive words, hard limits | **Accepted** ([0030](../docs/decisions/0030-sensitive-words-and-hard-limits.md)), both parts |
| 8, 9, 11: ignored passes, counts, English only | **Accepted** ([0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md)), with a tap on the pass link counting as the answer |
| 10: the number's definition | **Accepted** as an addition to [0025](../docs/decisions/0025-the-number-that-matters.md): 30 days. Thresholds still open |
| Deletion | **Accepted** as an addition to [0021](../docs/decisions/0021-member-deletion.md): a keyed hash, 12 months, pending a lawyer |
| Legal form | A sole proprietorship for the pilot, noted in [0023](../docs/decisions/0023-texting-in-canada.md) |
| 12, 13: decline reasons, a deposit | Not decided |
| The mailing address | Left open |

## Sources

- [Twilio changelog: business registration numbers required for toll-free messaging](https://www.twilio.com/en-us/changelog/business-registration-numbers-required-for-toll-free-messaging-p)
- [Twilio help: toll-free verification policy for collecting the business registration number](https://support.twilio.com/hc/en-us/articles/38266268244507-Toll-Free-Verification-Policy-for-Collecting-Business-Registration-Number)
- [TechCrunch on Series, 2026-04-24](https://techcrunch.com/2026/04/24/two-college-kids-raise-a-5-1-million-pre-seed-to-build-an-ai-social-network-in-imessage/)
- [Timeleft vs Meetup (Timeleft's blog)](https://timeleft.com/blog/timeleft-vs-meetup/)
- [Threvi's comparison with Timeleft (a competitor's page)](https://threvi.pages.dev/vs/timeleft)
- [Looped: Recurring Hangouts (App Store)](https://apps.apple.com/us/app/id6756885075)

## Fed into

- [0028](../docs/decisions/0028-pilot-gate-and-order-of-v1.md) (rejected), [0029](../docs/decisions/0029-weekly-rhythm-and-plan-approval.md), [0030](../docs/decisions/0030-sensitive-words-and-hard-limits.md) and [0031](../docs/decisions/0031-pass-rules-tap-ignored-counts-english.md) (accepted), and additions to [0021](../docs/decisions/0021-member-deletion.md), [0023](../docs/decisions/0023-texting-in-canada.md) and [0025](../docs/decisions/0025-the-number-that-matters.md).
- [Design 0001](../docs/design/0001-ask-get-a-pass-go.md): the tool table in §6, and a third fallback in §9.
- [Note 10](10-friendship-loneliness-and-landscape.md): the correction about Series.
- The [backlog](backlog.md): a deposit against no-shows, and a group that meets for a run of weeks.
