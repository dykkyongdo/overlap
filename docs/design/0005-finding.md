# 0005 design: ask, and it finds the thing

- **Status:** Built: F1 to F4, and F5's story and docs. The owner's done-when run in production and the v0.3.0 tag remain.
- **Date:** 2026-12-02
- **Builds on:** Accepted decisions [0035](../decisions/0035-an-ai-social-agent-asking-first.md) (asking first, standing asks, the forwarded link, on top of the listing platforms), [0036](../decisions/0036-approve-a-source-for-asked-answers.md) (a person approves a source once), [0022](../decisions/0022-find-events-and-stay-in-the-chat.md) (overlap finds events; answers to a question don't count against the weekly limit), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) (approved plans go out at once when asked for), [0030](../decisions/0030-sensitive-words-and-hard-limits.md) (hard limits are server rules), [0018](../decisions/0018-safety-before-launch.md) and [0024](../decisions/0024-introductions-both-say-yes.md) (blocks, checked in SQL), [0026](../decisions/0026-evals-and-cost-cap.md) (the golden set), [0017](../decisions/0017-migrations-dbmate.md).
- **Follows:** [design 0004](0004-safety.md), shipped as v0.2.0. It takes M1 to M3 of [design 0002](0002-find-coordinate-book.md); the relayed thread and booking stay there.
- **Evidence:** [research 20](../../research/20-reading-listing-platforms.md) and [research 09](../../research/09-event-sources-vancouver.md).
- **Who builds it:** as in designs 0001 and 0004. One iteration is one pull request; the owner runs git, applies Terraform, sets secrets and runs anything that spends Claude money.
- **Labels:** **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

## 1. The slice in one story

> The owner adds the library's feed, a community centre's calendar and Luma's Vancouver feed in the inbox and approves all three. That night the import brings in 40 plans.
> Sam texts: *"anything to do saturday?"*
> overlap, within seconds: *"Three for Saturday: 1) Kits run club, 9am, Kits Beach 2) Board games night, 2pm, Storm Crow 3) Open studio, 6pm, Main St. Reply 1, 2 or 3."*
> Sam: *"2"*. overlap: *"You're in for board games, Sat 2pm at Storm Crow. I'll remind you the day before."*
> Sam: *"tell me when there's a climbing night"*. overlap: *"Will do. I'll text you when one comes up, once a week at most. Say 'drop climbing' to stop."*
> Nine days later an import brings a climbing social. Sam gets one text about it, and replies IN.
> Next morning the owner opens the inbox, reads the four plans that were offered from sources the day before, and switches off one that turned out to be a private event.
> After Sam's yes: *"Going with a friend? Send them this: overlap…/p/k3x9"*. The page shows the plan and how to join, and nothing about Sam.

The words are drafts; the texts are settled in F2 to F4.

## 2. In and out of scope

| In | Out (later) |
| --- | --- |
| `sources`: a named iCal feed, approved once by a person | Ticketmaster and a live web search: whether each counts as one source is open ([index](../decisions/README.md#open)) |
| A daily import of every source that isn't switched off | Meetup and Eventbrite, closed without an organiser's link; organisers connecting a calendar comes with hosting ([0037](../decisions/0037-hosting-overlap-runs-the-plan.md)) |
| Adding a plan by hand in the inbox (today it is SQL) | The hosting form for members and organisers, the greeter, "still in?" (0037, its own design) |
| Up to three options answered at once, picked by a digit | The relayed thread and booking ([design 0002](0002-find-coordinate-book.md), M4 and M5) |
| The daily read of what went out, and switching a plan or source off | Unasked passes from sources: they wait for a person, plan by plan, as now |
| Standing asks: at most 3, one text a week each | The Tuesday matching workflow for unasked passes (0029) |
| "Free only" checked in SQL where a price is known | Distance and drinks limits: feeds don't carry that data |
| A reason that may use the last plan's answer | The pass page ([design 0003](0003-member-journey.md)) |
| The forwarded link and its page | The landing page; iMessage ([0032](../decisions/0032-imessage-first.md)) |
| Real members: `SEND_ONLY_TO` still holds only the owner's numbers | |

## 3. The parts

```mermaid
flowchart LR
  feeds["Feeds<br/>library, community centres, Luma"]
  imp["ImportWorkflow<br/>Temporal Schedule, daily"]
  pg[("Postgres<br/>sources, plans, standing_asks")]
  mdo["Member agent<br/>search, offer, keep"]
  inbox["Inbox (packages/web)<br/>sources, add a plan, daily read"]
  feeds --> imp --> pg
  imp -->|match new plans| pg
  mdo -->|plans_for| pg
  inbox -->|admin routes| pg
```

Three rules shape the build:

1. **"May this plan be offered at once?" is one SQL rule,** read by the agent's search, by `RequestWorkflow` and by the standing-ask match, as `blocked_at_plan` is today.
2. **The server writes the options text.** The model passes plan ids only, so no sentence it wrote about an unread plan reaches a member.
3. **A plan's text is data from outside.** It is stored and shown, cut to length, and never treated as instructions; one golden case tries it.

## 4. Data (migrations, each working with the running code)

- **`sources`** (new): name, kind (`ical`, or `bibliocommons` for the library, F1.7), URL, city and time zone, status (`proposed`, `approved`, `off`), who approved it and when, when it was last fetched and the last error.
- **`plans`** gains:
  - `source_id` (null for a plan someone typed in) and `source_event_id`, unique together, so an event is imported once;
  - `source_url`, the link back to the listing;
  - `price_cents`: null when unknown, 0 when known to be free;
  - `approved_at`: a person looked at this plan. Existing plans get their creation time, so nothing changes for them;
  - `off_at`: a person switched it off. Not `cancelled`, which means the plan itself isn't happening.
- **Offerable at once** (a SQL function): not switched off, and either `approved_at` is set or the plan's source is `approved`. A plan with neither can still be found; it waits for a person, as every asked pass does today.
- **`plans_for`** also hides, from a member whose limit is "free only", any plan whose price isn't known to be 0. Luma's feed carries no price [V], so those members see only plans known to be free: the library's, and typed-in ones whose price was given as 0. A higher limit hides a plan whose known price is over it, and not one whose price is unknown. [I]
- **`passes`** gains `option_no` (1 to 3; the options of one text share their `sent_at`, which tells the newest list from an older one) and `share_token` for the forwarded link.
- **`standing_asks`** (new): the member, their words, `active` or `dropped`, and when it last sent.

An imported plan has no meeting point; `meet_point` stays required for typed-in plans and is empty for imported ones, and the texts fall back to the venue.

## 5. Sources and the import

- **What a source is** (0036): one named feed or calendar. A plan someone types in is never a source.
- **Adding one:** the owner pastes a feed URL in the inbox. It starts `proposed`: its plans are imported and can be found, and each waits for a person. `approved` lets its plans answer a question at once. `off` stops the import and hides its plans.
- **`ImportWorkflow`** runs daily on a Temporal Schedule the worker creates if it's missing. One activity per source, so a broken feed doesn't stop the others: fetch, parse, upsert by source and event id, record the fetch. A last step marks plans that have passed as `done`.
- **What an event needs:** an id, a title, a start time and a place. One without all four is skipped, not guessed. So is a cancelled event, one whose place is only a link (Luma, when the host hides the address), and a second event with an id already seen. From the library, also an event that is online only, whose registration is full (it is imported on a later day if a place frees up), or that is only for children or teens: an event tagged for babies, children, tweens or teens and not also for adults, seniors or all ages (the owner, 2026-12-03). The parser returns the events and a count of what it skipped; the import returns both counts in the workflow's result, which Temporal keeps. The source row records only when it was fetched and the last error. A changed event updates its plan; an event that leaves the feed is left alone until it passes. `// ponytail: an event removed from a feed stays offerable until its date; mark it off when a feed shows it happens.`
- **Parsing** is a pure function in `packages/shared` (`ical.ts`), with no iCal library: the feeds looked at in F1.2 use plain times and no repeat rules [V], [research 21](../../research/21-the-first-feeds.md). A repeating or all-day event is skipped, and so is one changed occurrence of a repeating series.
- **Not only listing platforms** (the owner, 2026-12-03). Luma is one source among several, never the one the catalogue depends on: its feed isn't a documented API and its terms weren't read by a lawyer ([research 20](../../research/20-reading-listing-platforms.md)). The catalogue has four legs: public institutions' own calendars (the library, community centres), plans the owner types in, overlap's own hosted plans ([0037](../decisions/0037-hosting-overlap-runs-the-plan.md), the next slice), and listing platforms last. Switching Luma off must leave every "done when" in this design still passing.
- **The library gets its own parser** (F1.7). It publishes RSS with its own event fields, not iCal, and its events are free, which no iCal feed says [V], [research 21](../../research/21-the-first-feeds.md). `sources.kind` gains a second value by migration. The city's pages refuse a script [V], so the city is not a source.
- **As built (F1.3):** the Schedule is `import-daily`, 5 am Vancouver time, created by the worker when it starts if it is missing. A feed must be https on every redirect, answer in 20 seconds and be under 2 MB; a title, description, place and id each have a length cap. Only events still to come are imported. A plan is `done` once past its end, or 3 hours past its start when it has no end; if the feed later moves it to a coming date, it is `live` again.
- **Being polite:** one read a day per source (Luma asks for 12 hours at most [V]), with a user agent that names overlap. The library's feed gives 25 events a page, about half a day, so its read is its pages one after another, half a second apart, up to 20 (about ten days ahead), stopping at an empty page or one that repeats the last [V, research 21]. The Sources form has no kind: an address on `gateway.bibliocommons.com` is the library's, anything else is iCal.

## 6. Answering at once

1. `search_plans` returns up to 10 plans, each marked offerable or not, so the model can choose the best one to three.
2. A new tool, `offer_options`, takes 1 to 3 plan ids. The server checks each is offerable at once to this member (the rule in section 4, inside `plans_for`, so blocks and limits apply), writes one text from `copy.ts` with the plans' own facts, and saves one pass per option: asked for, already sent.
3. A plan that isn't offerable goes through `queue_pass`, as today: a person approves it.
4. **The pick is a fast-path word.** "1", "2" or "3" while options are open accepts that pass with no model call, and the others end. With no open options, a digit goes to the agent as any text does. Open means the digit came after the list's text went out and is the next thing they sent; a digit sent before they had the list, or after another text, goes to the agent.
5. `PassWorkflow` starts from "sent" for an option: it waits for the answer, then reminds the day before and asks the day after, as now. Unanswered options end after 48 hours or when the plan starts.

Answers to a question don't count against the weekly limit (0022); only the plan they say yes to is counted.

**The daily read** (0036, limit 3). The inbox lists every plan offered from an approved source in the last day, with the source's name and a "switch off" button for the plan and for the source. Switching off ends its unanswered options quietly; a member who already said yes is the owner's to text.

## 7. Standing asks

- Kept by the tool `keep_standing_ask(words)`, dropped by `drop_standing_ask`, and listed in the member's context so the agent can match "drop the climbing one". A fourth is refused by the server. STOP ends them all.
- **Not the open request of design 0001:** that one ends within 14 days and is found by `RequestWorkflow`. A standing ask doesn't expire.
- **Matching** runs as the last step of each import: for each active ask that hasn't sent in 7 days, the soonest plan in the next 14 days that `plans_for` finds for its words. An offerable plan goes out at once, as a pass with no option number; another waits for a person. Texts go between 9 am and 9 pm, and each is keyed by the ask and the plan, so a retry sends once.
- It rides the daily import, so no workflow waits per ask.

## 8. The rest of 0035

- **A reason that uses last time.** The member's context gains their answer about their last plan. The reason is saved on the pass and shown where a person approves it; it goes through the sensitive-word check (0030). Options sent at once carry facts only.
- **The forwarded link.** After a yes, one text offers a link. `GET /p/<token>` on the web Worker asks the agent for the plan's title, time, place and listing link, and shows how to join. It carries no reason, name or count, a tap answers nothing (0031), and it returns "this plan is over" after the plan. overlap texts nobody from it.
- **First lines.** Sign-up, terms and "how it works" lead with asking.

## 9. Milestones

One iteration is one pull request. 21 iterations after this document.

### F1. A catalogue with sources

| # | Build | Check |
| --- | --- | --- |
| 1.1 | The migration for `sources` and the new `plans` columns | up, rollback, up; existing tests pass |
| 1.2 | The real feeds read and noted ([research](../../research/README.md)); iCal text to plan fields as a pure function | Unit tests on saved samples; an event with no place is skipped |
| 1.3 | `ImportWorkflow`, its Schedule and activities | Time-skipping test; a second run adds no duplicates and a changed event updates |
| 1.4 | Admin routes: sources (list, add, approve, switch off), a source's plans, add a plan, switch a plan off | No token is refused; approving twice records once |
| 1.5 | The inbox's Sources page and the "add a plan" form | An action without the cookie is refused; locally a source is added, approved and imported |
| 1.6 | The runbook: the first sources, and running the import once by hand | The owner adds one feed in production |
| 1.7 | The library's RSS as a second source kind: a pure parser, the migration for `kind`, and the import choosing the parser by kind. Its plans get `price_cents` 0 | Unit tests on a saved sample; a cancelled or online-only event is skipped |

**Done when:** in production, the library's feed and one community centre's feed import with no duplicates on the second day. Luma's is added too, and nothing depends on it.

### F2. Answers go out at once

| # | Build | Check |
| --- | --- | --- |
| 2.1 | The "offerable at once" rule in SQL and in `plans_for`; "free only" | An unapproved source's plan is found but not offerable; a blocked plan stays hidden |
| 2.2 | `offer_options` and the options text | 4 plans refused; a plan needing approval is queued for a person |
| 2.3 | The digit pick on the fast path; `PassWorkflow` from "sent" | A retried turn accepts once; a digit with no open options goes to the agent |
| 2.4 | The daily read in the inbox | An offered plan appears; switching it off stops further offers |
| 2.5 | Golden cases: three options, nothing found, a description carrying instructions, a plan needing approval | The owner runs the set (about US$1) |

**Done when:** from the owner's phone, "anything saturday?" gets up to three options at once from an imported feed, "2" gets the pass, and the inbox shows what went out.

### F3. Standing asks

| # | Build | Check |
| --- | --- | --- |
| 3.1 | The migration and the rules: 3 per member, one text a week per ask | Rule tests; the SQL agrees |
| 3.2 | The two tools, the member's context, STOP | A fourth is refused; one is dropped by its words |
| 3.3 | Matching after each import | Two matches in a week send one text; a blocked plan is skipped |
| 3.4 | Golden cases: saved, a fourth refused, dropped | The owner runs the set |

**Done when:** "tell me when there's a climbing night" is saved, and the next import that brings one texts the owner once.

### F4. The rest of 0035

| # | Build | Check |
| --- | --- | --- |
| 4.1 | A reason may use the last plan's answer | A rule test and one golden case |
| 4.2 | The share token and the route that returns a plan's facts | No reason, names or count; "over" after the plan |
| 4.3 | The page, and the text that offers it | Locally the page shows the plan and how to join |
| 4.4 | First lines on sign-up, terms and "how it works" | Read by the owner |

### F5. Production, the docs and the tag

| # | Build | Check |
| --- | --- | --- |
| 5.1 | `pnpm story` grows an import and a standing ask; the runbook's done-when run; this document's "Settled while building"; architecture; `CLAUDE.md` | `/drift-check` |

**The done-when run,** from the owner's phone: approve a source; ask for Saturday and pick an option; keep a standing ask and get its text after an import; read the day's offers and switch one off; forward a link and open it.

**Settled while building.** What changed from the plan, by iteration:

- **F1.3, F1.7:** the import's limits, the Schedule's name and the library's own reader are in section 5 ("As built", "Being polite").
- **F2.1:** a cost limit hides a plan of unknown price only for "free only" (section 4).
- **F2.2:** `offer_options` checks each plan is offerable again as it writes it, and undoes the passes it wrote if a later write fails. Each option carries its date, since a search can span two Saturdays.
- **F2.3:** a digit is a pick only if the list went out and the digit is the next thing they sent, timed on Postgres's clock when the list is written (section 6, item 4). The yes is written last.
- **F2.4:** the daily read lists every plan from a source, not approved by a person, that went out in the last day as an option or as a standing ask's match. `// ponytail: an asked pass a person approved on its own shows too; a pass doesn't record who approved it.`
- **F3.1:** a week is 168 hours, so it is the same across a clock change. The limit of 3 is a trigger that locks the member's row without blocking other inserts.
- **F3.3:** the match takes the soonest findable plan in the next 14 days, not only plans the import just added; `plans_for` already leaves out plans the member had a pass for. The week starts when the match is written, so a match waiting for a person keeps its ask quiet too. An offerable match is written approved, with no option number, and texted between 9 am and 9 pm with no person in between (`PassWorkflow(id, "approved")`); the others wait in the inbox. A plan starting before the next texting time is skipped, and one ask that fails doesn't stop the rest. The text is the pass offer with "You asked me to tell you about <words>." and the stop line.
- **F4.1:** "last plan" is the latest answered plan; "didn't make it" doesn't count, as it says nothing about how a plan went. One line of their note.
- **F4.2:** every pass gets a `share_token` (22 characters, base64url) when written, and the route serves it only while the pass is accepted. After the plan it says "over" (410); after a STOP, or for any other token, it is not found.
- **F4.3:** the link goes in the "You're in" text, once the worker knows the web's address (`WEB_URL`, from Terraform's `web_url`; runbook, "The forwarded link"). The page isn't indexed and its listing link sends no referrer.
- **F4.4:** "How it works" lives only in the MVP, which takes no new features, so it is unchanged. The terms now list what a standing ask sends.
- **After F5.1:** an open request (design 0001) now reads the rule too: an offerable find is written approved and texted with no person in between, like a standing ask's match; any other waits as before. The comment in `20261204000000_offerable.sql` saying only the agent's search reads it is out of date; applied migrations stay as they are.
- **F5.1:** `pnpm story` keeps a standing ask (a fourth Claude turn) and runs the import twice against a feed it serves: one text, then nothing more that week.

**Ships as v0.3.0** once F1 to F5 work end to end: the owner's run in `infra/deploy-runbook.md`, "The done-when run (design 0005, F5)".

**Needed from the owner:** which feeds to approve first (F1.6), and whether Luma's feed is fine to use before a lawyer reads its terms (section 11).

**What it costs.** Nothing new each month: one short workflow a day on the worker already running, and the feeds are free. [I] The owner's runs: the golden set about US$1 a time, `pnpm story` a few cents.

## 10. Decided (2026-12-02)

With the owner, before this document was written:

1. **Finding is the next slice,** ahead of hosting, the thread and booking, and the work for a first member.
2. **0035, 0036, 0037 and 0032 are Accepted.** This slice builds 0035 and 0036.
3. **Ticketmaster, a live web search, Meetup and Eventbrite are left out.**
4. **The catalogue doesn't rest on listing platforms** (2026-12-03, section 5). The library's feed is added in F1.7, and Luma is one source among several.

Chosen in this document, and the owner's to change before F2:

- **A source can be imported before it is approved.** Its plans are found and wait for a person, so the owner can see what a feed carries before trusting it.
- **Options sent at once carry no reason,** only the plan's facts, because nobody reads them first. 0029 pictured a reason on each, checked by rules.
- **A switched-off plan tells nobody.** A member who already said yes hears from the owner.

## 11. Risks to check early

- **Luma's feeds aren't a documented API.** The URLs can change, and its terms were read by keyword, not by a lawyer [V for the read, research 20]. A source's last error shows in the inbox, and a lawyer's read is in the index's "Open".
- **A source can publish a plan that is wrong for overlap** (private, 18+ in a way that matters, not welcoming). The daily read is the only control, and it adds to the owner's hours. [I]
- **The same event on two feeds** becomes two plans, since the unique key is per source. `// ponytail: no matching across sources; add it when two approved feeds overlap in practice.`
- **Word matching is thin.** `plans_for` matches any word, so "climbing" finds "climbing" and misses "bouldering". With hundreds of plans this matters more than it did with twenty. Measured in F2.5's golden cases before anything is changed. [I]
- **A digit is also an ordinary text.** "2" means the second option only while options are open, and they end after 48 hours.
- **Time zones.** RDS's tzdata puts Vancouver on UTC-8 in winter and the runtimes on UTC-7 all year (design 0001). Feed times are converted in code and stored as UTC.
