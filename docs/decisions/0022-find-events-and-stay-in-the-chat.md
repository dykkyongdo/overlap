# 0022 overlap finds events, and stays in the chat after it connects people

- **Status:** Proposed
- **Date:** 2026-11-09
- **Decision:** Three steps, each one usable without the next:
  1. **overlap finds the plans itself.** A member texts "anything to do this weekend?" and overlap searches outside listings (event sites, venues, city calendars) as well as plans hosted on overlap. It replies with a pass, the same as any other ([0006](0006-one-pass-for-everything.md)).
  2. **It finds someone to go with.** When it finds a plan, overlap also looks for another member who is free then, or who already plans to go, and offers both of them an introduction. This is the "friend to go with" kind from [0002](0002-audience-and-v1-scope.md), started by a member's question instead of by matching.
  3. **overlap stays in the chat.** After the introduction, overlap keeps a small thread going for that plan with the people in it. It helps them decide (time, place, which of two options), reminds them, and sends booking or ticket links. It stays until the day after, then asks how it went.

  **Recommendation:** accept 1 and 2 for v1. Accept 3 for v1 in its *relayed* form, with overlap booking free RSVPs and simple forms itself (below). A real group chat and paying on members' behalf wait for later decisions.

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

- **overlap books free things, and links for the rest** (recommended for v1). Once a member says yes, overlap's agent fills in free RSVPs and simple booking forms itself, using that member's name and email, the way Claude or Meta's Muse does in a browser. Anything that costs money, or any site that blocks it, gets the link instead, and overlap checks that people got in ("did you get tickets?"). Nothing is paid for through overlap.
- **Links only.** Simplest and never blocked, but the member does the last step themselves.
- **overlap books and pays.** This is the "does everything" version. It needs payments, a card on file, refunds and the venues' rules. It waits for the pricing decision ([backlog](../../research/backlog.md#pricing)).

  Today paying is mostly blocked outside overlap anyway ([research 05](../../research/05-agents-booking-and-payments.md)). Ticket sellers don't let agents buy. Big booking sites detect browser agents (Resy has banned accounts), so they need partner deals. Agent payments in Canada are still a bank test, and Stripe's agent wallet asks the person to approve every purchase. The one thing possible now is taking payment for plans hosted on overlap, where overlap is the seller.

  **What to build now so booking can come later without a rebuild:**
  - Each plan records how you get in: a link, a form the agent can fill in, a partner booking, or a payment through overlap. If the agent's attempt fails, it falls back to sending the link.
  - The agent fills in a form with a member's details only after that member says yes to that plan. Sharing their name and email with the venue is said up front, at sign-up and in the yes.
  - Anything that commits a member (an RSVP, a booking, later a payment) is a pending action. It waits for that member's own yes in the thread, the way a pass does.
  - overlap never stores card numbers.

  **Connectors** ([research 05](../../research/05-agents-booking-and-payments.md#connectors)). There are two kinds:
  - **Partner connectors**, where overlap connects to a business (OpenTable, Meetup, Ticketmaster). Those that can book need a partner deal; the open ones only search. v1 uses the search ones, and applies for partner access once there are members, Meetup first.
  - **Member connectors**, where a member links their own account. v1 can offer Google Calendar, so overlap knows when a member is free and adds plans they said yes to.

  Each connector is another tool behind the same server checks ([0007](0007-agent-claude-with-tools.md)), so adding one doesn't change the design.

**For step 1 (where events come from):** not decided here. It needs research first (below).

## Evidence

- Cold start for a new city with no hosts: [I] from v1 starting in one city with no users ([0003](0003-canada-first.md)).
- Plans fall apart in the back-and-forth: [I], not measured. The pilot's day-after answers can test it.
- Group MMS shows every number and is limited to US/Canada: [S], not re-checked against Twilio's docs.
- Event sources: which APIs exist for Vancouver (for example Ticketmaster Discovery, Meetup, venue and city calendars), what their terms allow (storing and showing listings, scraping) and what they cost: [?]. Needs a research note before step 1 has a design.
- What agents can book and pay for in Canada today: [research 05](../../research/05-agents-booking-and-payments.md) (mostly [S]; Visa Canada, Stripe's agent wallet and Zest are [V]).
- Zest already does group chat, in-thread voting and table booking over text, for restaurants in New York: [V] ([TechCrunch](https://techcrunch.com/2026/10/30/zests-new-ai-agent-finds-restaurants-and-books-reservations-over-text/)).
- The owner's idea on 2026-11-09.

## Consequences

- **Plans gain a source.** A plan is either hosted on overlap or found outside (with its link and where it came from). Found plans go through the same pass, the same weekly limit and the same review by a person ([0006](0006-one-pass-for-everything.md)).
- **Answers to a question don't count as unasked passes.** When a member asks "anything this weekend?", the options overlap sends back are an answer, not a pass pushed at them, so they shouldn't use up the 2-in-7-days limit. Only the one they say yes to becomes a pass. This needs to be written into [0004](0004-two-way-agent.md) or here before it's built.
- **The relayed thread** is a new workflow for each plan's group: it opens with the introduction and closes the day after. Each member's agent gets tools to post to the thread and read it. The server checks every relayed message: no phone numbers, addresses, links outside the allowed list or contact handles pass through, and BLOCK or REPORT takes the person out of the thread at once ([0018](0018-safety-before-launch.md)).
- **Texting hours and cost.** Relayed texts still follow 9 am to 9 pm. One message in a three-person thread is two outgoing texts, so the thread needs a cap per plan, part of the cost cap already open in [0019](0019-agent-model.md).
- **Calendar access is opt-in and narrow.** A member chooses to connect their calendar, can disconnect it at any time, and overlap reads only when they're busy or free. It never reads event titles or who else is invited. Free and busy times stay in that member's Durable Object, are never shown to another member, and are deleted with the member ([0021](0021-member-deletion.md)).
- **Review during the pilot.** A person approves introductions and passes, as now. Relayed messages between members can't wait for approval, so they rely on the server's checks and on REPORT. That's a change to the pilot rule and has to be accepted explicitly.
- **Next:** the build plan is [design 0002](../design/0002-find-coordinate-book.md), using the sources in [research 05](../../research/05-agents-booking-and-payments.md). `docs/architecture.md` changes only once this is Accepted.
