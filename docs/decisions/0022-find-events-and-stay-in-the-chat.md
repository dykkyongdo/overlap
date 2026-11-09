# 0022 overlap finds events, and stays in the chat after it connects people

- **Status:** Proposed
- **Date:** 2026-11-09
- **Decision:** Three steps, each one usable without the next:
  1. **overlap finds the plans itself.** A member texts "anything to do this weekend?" and overlap searches outside listings (event sites, venues, city calendars) as well as plans hosted on overlap. It replies with a pass, the same as any other ([0006](0006-one-pass-for-everything.md)).
  2. **It finds someone to go with.** When it finds a plan, overlap also looks for another member who is free then, or who already plans to go, and offers both of them an introduction. This is the "friend to go with" kind from [0002](0002-audience-and-v1-scope.md), started by a member's question instead of by matching.
  3. **overlap stays in the chat.** After the introduction, overlap keeps a small thread going for that plan with the people in it. It helps them decide (time, place, which of two options), reminds them, and sends booking or ticket links. It stays until the day after, then asks how it went.

  **Recommendation:** accept 1 and 2 for v1. Accept 3 for v1 only in its *relayed* form (below). A real group chat and booking on members' behalf wait for later decisions.

## Why it matters

Without step 1, overlap only has what hosts post, and in a new city that's almost nothing. That's the cold-start problem: one person texts "anything this weekend?", gets "not yet", and doesn't come back. With outside listings there is always an answer. Hosted plans and other members then make that answer better than an events app.

Step 3 is where overlap goes from "sent you a link" to "got you there". Most plans between new people fall apart in the back-and-forth ("what time works?", "who's buying tickets?"). If overlap handles that, more introductions turn into real meetings, and that's the one number that matters ([architecture](../architecture.md#2-product-v1): the share of people who go to a second plan).

It also touches three rules that hold today, so it needs a decision before anyone builds it:

- **Fit, not facts.** A pairing shares a first name and a meeting point only. A group text would show everyone's phone number.
- **Non-goal: open chat between members.** A thread per plan is a narrow kind of chat, and it ends.
- **Non-goal: payments.** Booking on someone's behalf means paying.

## Options considered

**For step 3 (staying in the chat):**

- **Relayed thread** (recommended for v1). Every member texts only overlap's number, as now. overlap passes messages on ("Sam says: 7 works, see you at the gate") and adds its own suggestions. No number is ever shown. It works in SMS today, on the per-member agent we already have ([0007](0007-agent-claude-with-tools.md), [0008](0008-platform-cloudflare-and-temporal.md)). The thread closes the day after the plan. Downsides: it feels less like a real group chat, and every relayed text costs one outgoing SMS per person.
- **Real group text (group MMS) with overlap in it.** Feels natural. But every member sees everyone else's number, which breaks fit-not-facts, and BLOCK can't stop a group text that's already open. Group MMS through Twilio is limited to US and Canadian numbers and doesn't work everywhere [S]. Not for v1.
- **A chat on the web pass page.** Numbers stay private and there's room for polls and buttons. But it's a page people have to open, and that's close to the feed we said we wouldn't build. Possible later, next to the relayed thread.
- **No thread.** overlap introduces people and steps back, as in v1 today. Simplest, but plans die in the back-and-forth.

**For booking:**

- **Links only** (recommended for v1). overlap sends the ticket or RSVP link and checks that people got in ("did you get tickets?"). Nothing is paid for through overlap.
- **overlap books and pays.** This is the "does everything" version. It needs payments, a card on file, refunds and the venues' rules. It waits for the pricing decision ([backlog](../../research/backlog.md#pricing)).

**For step 1 (where events come from):** not decided here. It needs research first (below).

## Evidence

- Cold start for a new city with no hosts: [I] from v1 starting in one city with no users ([0003](0003-canada-first.md)).
- Plans fall apart in the back-and-forth: [I], not measured. The pilot's day-after answers can test it.
- Group MMS shows every number and is limited to US/Canada: [S], not re-checked against Twilio's docs.
- Event sources: which APIs exist for Vancouver (for example Ticketmaster Discovery, Meetup, venue and city calendars), what their terms allow (storing and showing listings, scraping) and what they cost: [?]. Needs a research note before step 1 has a design.
- The owner's idea on 2026-11-09.

## Consequences

- **Plans gain a source.** A plan is either hosted on overlap or found outside (with its link and where it came from). Found plans go through the same pass, the same weekly limit and the same review by a person ([0006](0006-one-pass-for-everything.md)).
- **Answers to a question don't count as unasked passes.** When a member asks "anything this weekend?", the options overlap sends back are an answer, not a pass pushed at them, so they shouldn't use up the 2-in-7-days limit. Only the one they say yes to becomes a pass. This needs to be written into [0004](0004-two-way-agent.md) or here before it's built.
- **The relayed thread** is a new workflow for each plan's group: it opens with the introduction and closes the day after. Each member's agent gets tools to post to the thread and read it. The server checks every relayed message: no phone numbers, addresses, links outside the allowed list or contact handles pass through, and BLOCK or REPORT takes the person out of the thread at once ([0018](0018-safety-before-launch.md)).
- **Texting hours and cost.** Relayed texts still follow 9 am to 9 pm. One message in a three-person thread is two outgoing texts, so the thread needs a cap per plan, part of the cost cap already open in [0019](0019-agent-model.md).
- **Review during the pilot.** A person approves introductions and passes, as now. Relayed messages between members can't wait for approval, so they rely on the server's checks and on REPORT. That's a change to the pilot rule and has to be accepted explicitly.
- **Next:** a research note on event sources for Vancouver, then a design doc per step. `docs/architecture.md` changes only once this is Accepted.
