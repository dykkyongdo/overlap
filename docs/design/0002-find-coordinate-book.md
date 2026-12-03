# 0002 design: find it, bring someone, sort it out, get in

- **Status:** Proposed build plan. Nothing here is built. Finding (M1 to M3: the migration, the import, three options) moved to [design 0005](0005-finding.md) on 2026-12-02, and the introduction half of M3 to [design 0004](0004-safety.md); what stays here is the relayed thread (M4), booking (M5), the calendar (M6) and the live Ticketmaster search. It builds on [0022](../decisions/0022-find-events-and-stay-in-the-chat.md), Accepted on 2026-11-10.
- **Date:** 2026-11-09
- **Builds on:** [0022](../decisions/0022-find-events-and-stay-in-the-chat.md), and [0004](../decisions/0004-two-way-agent.md) (two-way agent), [0006](../decisions/0006-one-pass-for-everything.md) (one pass), [0007](../decisions/0007-agent-claude-with-tools.md) (tools, the server checks every call), [0008](../decisions/0008-platform-cloudflare-and-temporal.md)–[0010](../decisions/0010-storage-hybrid.md) (Cloudflare, Temporal, storage), [0018](../decisions/0018-safety-before-launch.md) (REPORT, BLOCK, public first meetings), [0024](../decisions/0024-introductions-both-say-yes.md) (both say yes before a name is shared). Comes after [design 0001](0001-ask-get-a-pass-go.md).
- **Evidence:** [research 05](../../research/05-agents-booking-and-payments.md). Labels: **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

## 1. The slice in one story

> Sam texts: *"anything to do saturday?"*
> overlap: *"Three that fit: (1) Kits run club 9am, free (2) board games at Storm Crow 2pm, free (3) Jazz at Frankie's 8pm, $25. Want any? Someone else is looking for something Saturday too, if you'd like company."*
> Sam: *"2, and yes to company"*
> The owner approves the introduction. Priya gets the same offer, with no name in it, and says yes. Only now does each learn the other's first name ([0024](../decisions/0024-introductions-both-say-yes.md)).
> overlap, to both: *"You're both in for board games at Storm Crow, Sat 2pm. I'll keep this thread going until then. Anything you text me goes to the other person."*
> Priya: *"2 or 2:30? I'm coming from Main"* → Sam sees *"Priya: 2 or 2:30? I'm coming from Main"*
> overlap: *"Vote: 1 for 2pm, 2 for 2:30."* Both reply 2. *"2:30 it is."*
> overlap: *"It's a free RSVP. Want me to sign you both up? I'd use your first name and email."* Both: *"yes"*. overlap fills in the form and texts: *"Done, you're both on the list."*
> Saturday 10am: *"Today 2:30, Storm Crow on Commercial. Priya will be by the door."*
> Sunday 10am, to each: *"How was it?"* The thread closes.

## 2. What works today, and what this plan uses

| Need | Use | Why this one | Evidence |
| --- | --- | --- | --- |
| Events from outside overlap | Ticketmaster Discovery API (`countryCode=CA`, Vancouver), **searched live when a member asks**, with results cached for a day | Its terms let Ticketmaster block apps whose calls aren't "primarily in response to direct user actions", so no bulk daily import | [V] [terms](https://developer.ticketmaster.com/support/terms-of-use/) |
| | **The owner adds plans by hand during the pilot**, about 20 a week, through the hosting form | The survey found that venue sites rarely publish machine-readable events (below). For one city and a few dozen members, a person picking good plans beats a pipeline | [V] survey |
| | iCal and RSS feeds from the city, the library and community calendars | Free and meant to be subscribed to; the first source in [0022](../decisions/0022-find-events-and-stay-in-the-chat.md) | [S] [research 09](../../research/09-event-sources-vancouver.md) |
| | iCal feeds from a short list of venues that publish one and allow it | Only 1 of 24 venues surveyed has a feed | [V] survey |
| Community events | **Organisers connect their own calendars**: Luma, Meetup Pro and Eventbrite APIs, each covering only the organiser's own events | Official and allowed. A run club that wants members gives overlap access. It's also how communities join ([0002](../decisions/0002-audience-and-v1-scope.md)) | Luma [S]; Meetup Pro only [S]; Eventbrite's organisation endpoint [S] |
| | overlap's own hosting form | Already planned | — |
| Someone to go with | Other members' open requests and "I'm free" offers, already in Postgres | No new data needed | design 0001 |
| Sorting it out | A relayed thread through overlap's one number | Numbers stay hidden; works over plain SMS | 0022 |
| Getting in | 1. The link (always). 2. A browser agent for free RSVPs on approved sites. 3. Partner connectors, later | Each falls back to the one before it | research 05 |
| The browser | Cloudflare Browser Run (Browser Rendering) | Already on our platform. 10 hours a month included, then $0.09 an hour | [V] [pricing](https://developers.cloudflare.com/browser-run/pricing/) |
| Calendars (optional, last) | Google Calendar's `calendar.freebusy` scope | Free and busy times only, no event details | Scope [V]; whether Google classes it as sensitive [?] |

**Not used:** reading Meetup, Eventbrite or Luma search pages. Their pages carry the event data (40, 19 and 12 events in schema.org markup on the Vancouver pages), but using those pages as a feed is scraping, and their terms haven't been checked. [V] survey; terms [?] Ticketmaster checkout and restaurant platforms, because they need partner deals. Payments, which wait for the pricing decision.

## 3. The parts

```mermaid
flowchart LR
  subgraph sources["Sources (daily)"]
    feeds["City, library, community<br/>and venue feeds"]
    org["Organiser calendars<br/>Luma / Meetup Pro / Eventbrite"]
  end
  ingest["ImportWorkflow<br/>Temporal, daily"]
  pg[("Postgres<br/>plans, threads")]
  mdo["Member Durable Object<br/>agent + tools"]
  thread["ThreadWorkflow<br/>one per plan group"]
  book["BookingWorkflow<br/>one per booking"]
  br["Cloudflare Browser Run"]
  sources --> ingest --> pg
  mdo -->|search_plans, find_company| pg
  mdo -->|live search, cached a day| tm["Ticketmaster Discovery"]
  mdo -->|post, vote| thread
  thread -->|relay texts| mdo
  thread --> book --> br
```

### 3.1 Plans gain a source and a way in (migration)

New columns on `plans`:
- `source`: `hosted`, `ticketmaster`, `feed` or `organiser`.
- `source_url`, plus `source_id`, which stops the same event being imported twice.
- `price_cents`, null when it's free.
- `access`: how a member gets in. `link`, `form` (a free RSVP the browser can fill in), `partner` (later) or `overlap_pay` (later).
- `form_domain`, for `form` plans only: the domain the browser agent is allowed to fill in.

`access = form` is set only when the domain is on the approved list and the plan is free. Everything else is `link`.

### 3.2 `ImportWorkflow` (Temporal, scheduled daily)

1. Fetch each source: the city, library and community feeds, the venue iCal feeds and organiser calendars, not Ticketmaster.
2. Turn each event into a plan.
3. Upsert by source and `source_id`.
4. Close plans that have passed.

Each source is one activity, so a broken feed doesn't stop the others. Imported plans go through the same pass, limit and approval as hosted ones ([0006](../decisions/0006-one-pass-for-everything.md)).

### 3.3 The agent's new tools (server-checked, [0007](../decisions/0007-agent-claude-with-tools.md))

| Tool | Does | The server checks |
| --- | --- | --- |
| `search_plans(when, what)` | Up to 3 open plans that fit the member's words: overlap's plans first, then a live Ticketmaster search, cached for a day | Open, inside the time asked about, not with blocked people. A plan's Ticketmaster data is deleted within 24 hours if Ticketmaster asks |
| `find_company(plan)` | Members with an open request or "I'm free" for that time who'd fit | No block or report between the two ([0024](../decisions/0024-introductions-both-say-yes.md)); the person isn't paused (a person's decision, never automatic); they're under the weekly limit. Results become `propose_intro`, which a person approves |
| `thread_post(text)` | overlap's own message in the thread (a suggestion, an answer) | The thread is open; quiet hours; the cap |
| `thread_vote(options)` | Sends "1 for …, 2 for …" and counts the replies | 2 to 4 options |
| `request_booking(plan)` | Asks each member "want me to sign you up?" | `access = form`; the plan is free; the domain is approved |

### 3.4 `ThreadWorkflow`, one per group going to a plan

- **Opens** when the second person accepts the introduction.
- **Closes** the day after the plan, after the follow-up question.

**Routing.**
- A member can have **one open thread at a time**. While it's open, everything they text goes to the thread, except fast-path words (STOP, REPORT, BLOCK, LEAVE) and messages addressed to overlap ("overlap, …", "@overlap"). Those go to their agent.
- Relayed text reads *"Priya: …"*.

  `// ponytail: one open thread per member keeps routing unambiguous; add a thread picker ("which plan?") when people go to two plans in the same week.`

**The server filter on every relayed message** happens in code, not the prompt.
- **Blocked:** phone numbers, email addresses, social handles, street addresses, and links not on the approved list.
- **What happens:** a blocked message isn't sent, and the sender gets *"I can't pass on contact details. Meet at the plan first."*
- **Why:** first meetings in public ([0018](../decisions/0018-safety-before-launch.md)).

**Limits.**
- 40 relayed messages per thread in total. This number is a proposal: [0022](../decisions/0022-find-events-and-stay-in-the-chat.md) leaves the cap open for the owner to set.
- Nothing between 9 pm and 9 am; those wait until morning.
- At 2 people, each message is one outgoing text, about 1.6¢ ([research 02](../../research/02-costs.md): $0.0083 a segment plus a carrier fee of about $0.008, [V]). The cap holds a thread to about 65¢ at most. [I]

**Safety.**
- REPORT or BLOCK removes that person from the thread at once, and the other person is told *"Sam has left the plan."*
- LEAVE lets anyone go quietly.

### 3.5 `BookingWorkflow`, one per booking

1. Each member says yes (fast path).
2. The first time, overlap asks for an email and says it will share their first name and email with this venue. It's stored in their Durable Object.
3. **One attempt in Cloudflare Browser Run**, driven by Claude's computer-use tool:
   - It may visit only `form_domain`.
   - It fills in name and email, submits, and saves a screenshot of the confirmation.
4. **It stops and sends the link instead** if it sees any of these: a payment field, a CAPTCHA, a login wall, a page it doesn't expect, or anything taking more than 3 minutes.
5. **Afterwards:** on success, *"Done, you're both on the list"*, and the screenshot goes to the admin page. On failure, *"Here's the link to sign up, it takes a minute: …"*, and later *"Did you get in?"*

**Cost:** about 3 browser minutes per booking, which is less than a cent above the 10 free hours a month. [I], from the [V] price.

### 3.6 Calendar (optional, last)

- "Connect your calendar" on the web, with the `calendar.freebusy` scope.
- `find_company` then also counts members whose calendar shows them free, but only those who connected.
- Free and busy times live in the member's Durable Object and are deleted with the member.
- **Before building:** check in Google Cloud Console whether this scope needs Google's verification. Google's page gives 3 to 5 business days for sensitive scopes. [S]

## 4. Steps

| Step | Build | What it teaches | Done when |
| --- | --- | --- | --- |
| M1 | Moved to [design 0005](0005-finding.md), F1. The migration, and the owner adding plans through the hosting form | Migrations, the new plan columns | 20 real Vancouver plans for the next two weeks are in `plans` |
| M2 | iCal import moved to [design 0005](0005-finding.md), F1; organiser calendars and Ticketmaster stay here. `ImportWorkflow` for iCal and organiser calendars (a Luma key first), plus a live Ticketmaster search with a day's cache | Scheduled workflows, upserts, parsing iCal, keeping secrets per organiser, an API under a quota | One organiser's calendar and Granville Island's feed import with no duplicates after a second run; a Ticketmaster search returns Vancouver events |
| M3 | `search_plans` and `find_company` in the agent. `find_company`, `propose_intro` and the introduction's two passes are built in [design 0004](0004-safety.md), S4 (moved 2026-11-29: 0018's public-place rule is a rule on `propose_intro`); the three options and the "free only" limit are built in [design 0005](0005-finding.md), F2 | Tool design, SQL checks for blocks and limits | "anything saturday?" gets 3 options, and an introduction is queued for approval |
| M4 | `ThreadWorkflow`: routing, relaying, the filter, the cap, quiet hours, LEAVE | Long-lived workflows with signals, a server-side filter | A two-phone test: relay, vote, a phone number blocked, closes the day after |
| M5 | `BookingWorkflow` with Browser Run and the link fallback | Browser automation, stopping safely, fallbacks | 1 test form books; a page with a CAPTCHA falls back to the link |
| M6 | (optional) calendar free and busy | OAuth, minimal scopes | A connected test calendar changes `find_company`'s results |

**Its version is set when it is scheduled.** v0.1.0 is design 0001, v0.2.0 the safety slice and v0.3.0 finding ([design 0005](0005-finding.md)).

## 5. Decided with 0022, and still open

Questions 1 and 2 were decided when [0022](../decisions/0022-find-events-and-stay-in-the-chat.md) was accepted on 2026-11-10. Questions 3 and 4 are still the owner's to decide; each has a recommendation and the reason.

1. **Do the options sent after a question count toward the 2-a-week limit?**
   - **Decided: no.** The member asked, so it's an answer, not overlap reaching out.
   - Cap it at 3 options per question, and count only the plan they say yes to.
   - Passes overlap sends unasked keep the 2-in-7-days limit.
2. **Can relayed messages go out without a person approving each one?**
   - **Decided: yes**, during the pilot too. A conversation that waits hours for approval stops being a conversation.
   - What keeps it safe: the server filter for contact details, the message cap, REPORT, BLOCK and LEAVE.
   - During the pilot the owner also reads every open thread once a day on the admin page. At pilot size that's a few minutes.
3. **Does sharing a first name and email with a venue fit "fit, not facts"?**
   - **Recommended: yes, for outside venues and platforms only.** The rule protects members from each other and from hosts. A venue's RSVP list is what the member asked to be on.
   - The member is told at sign-up and again in each yes.
   - **Never for a plan another member hosts:** that host gets a first name only, as now.
4. **Should the browser agent identify itself to sites?**
   - **Recommended: yes**, in its user agent now and with Web Bot Auth later. Never pretend to be a person.
   - The survey shows why. Granville Island's robots.txt blocks Anthropic's, OpenAI's and other AI crawlers, and its content signals say no to AI training. Pretending to be human there would go against the site's stated rules.
   - A site that blocks an agent that identifies itself gets the link instead.

**Decided with [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) (2026-11-11): are the options in §1's story approved by a person?** The plan is, once. Options drawn from plans a person has already approved go out at once, as the story shows. Results from a live outside search (Ticketmaster) wait for a person. Unasked passes go out on Tuesdays at about 6 pm.

**Decided with [0036](../decisions/0036-approve-a-source-for-asked-answers.md) (2026-12-02):** a person may approve a source once, and its plans then answer a question at once. Built in [design 0005](0005-finding.md).

## 6. Checks run on 2026-11-09

### Do Vancouver venues publish their events in a standard format?

**No: 2 of 24.** [V], fetched with a plain request.
- **Publish schema.org `Event` markup:** the Commodore Ballroom (36 events, Live Nation's site) and Granville Island (12, also an iCal feed).
- **Neither markup nor a feed:** the other 22, including the Rio, the Cultch, the Rickshaw, the Chan Centre, the Vogue, VIFF, the Fox and the Biltmore. Several build their pages in the browser, so a plain request gets an empty page.
- **No usable page:** the City's events page and the Park Board's page refused the request (403), and so did the Aquarium. Two more returned 404, possibly because the URLs we guessed were wrong.
- **Where venues sell:** most link out to Ticketmaster, TicketWeb or Eventbrite.

The events are on the ticketing platforms, not the venue sites. **So:** live Ticketmaster search, organiser connections, the owner adding plans by hand during the pilot, and venue feeds only where they exist.

### Do Ticketmaster's developer terms allow this?

**Yes for search and short caching, with two catches.** [V] ([terms](https://developer.ticketmaster.com/support/terms-of-use/))
- **Storing:** "Cache or store any Event Content other than for reasonable periods in order to provide the service" is forbidden, so a day's cache is fine. Content must be removed within 24 hours if the owner asks.
- **Calls not made for a person:** Ticketmaster may block apps that make many calls "not primarily in response to direct user actions". That rules out a bulk daily import, so search live when a member asks.
- **Revenue:** you may not "derive revenues from the use or provision of the Ticketmaster API… except as set forth below", and no exception appears on the page. While overlap is free, this doesn't matter. **Before charging members** (the pricing question), ask Ticketmaster or use its affiliate programme. [?]

### Can a browser agent complete real RSVP forms?

**Not run against live events,** because a test would put fake people on real organisers' lists. What we checked instead:
- **Luma:** registration needs only a name and email, with no account. [S] ([Luma help](https://help.luma.com/p/event-registration-process)) The sample Vancouver event didn't need the organiser's approval. [V] **A good candidate.**
- **Eventbrite:** the Vancouver listing page loads reCAPTCHA. [V] Checkout likely has a challenge, so expect it to fall back to the link. [I]
- **Meetup:** RSVPs need a Meetup account and sign-in [I], so it falls back to the link, or to the organiser's own connection.

**The proper test, before M5 is done:**
1. The owner creates 10 free test events across Luma, Eventbrite, a Google Form and a Tally form.
2. The browser agent signs a test member up to each one.
3. **If 7 or more succeed**, ship browser booking for those platforms. **If fewer**, ship links only and keep the browser behind a flag.

## 7. Risks still to check

- **Can a member mix up talking to the thread and talking to overlap?** Test routing with two people before M4 is done.
- **Eventbrite's and Luma's terms for organiser-connected data**, and Meetup Pro's cost for an organiser. [?]
- **Whether Google classes `calendar.freebusy` as sensitive,** checked in the Cloud Console before M6. [?]
