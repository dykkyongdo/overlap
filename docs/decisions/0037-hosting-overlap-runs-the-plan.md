# 0037 Hosting: overlap runs the plan, and a member greets

- **Status:** Accepted
- **Date:** 2026-12-01
- **Accepted:** 2026-12-02, by the owner. Nothing is built yet: hosting gets its own design after [design 0005](../design/0005-finding.md).
- **Decision:** Seven things:
  1. **overlap runs plans itself.** Small group plans at a public place a person picks, weekly where it can be. They are the first source of hosted plans.
  2. **A greeter, asked each time.** The day before, overlap asks one member who is going: "would you get there ten minutes early and say hi? I'll tell you who's coming." They get first names only. If they say no, overlap asks the next one. If nobody says yes, the plan still runs.
  3. **Confirm, and call it.** The morning of, overlap asks everyone "still in?". The greeter hears an honest headcount. If fewer than 3 are still in, overlap tells them and offers another plan instead.
  4. **The same people again.** After a plan that went well, the members who came are offered its next session before anyone else.
  5. **Member-started plans come second.** "I want to host a hike Saturday" starts one by text: overlap asks only for what is missing, reads the plan back, and a person approves it. It then gets items 2 to 4. During the pilot these are group plans in public places only.
  6. **Hosts get help with the listing, and overlap promotes it.** A host, whether a member or an outside organiser, tells the agent about a plan by text or on the form ([design 0002](../design/0002-find-coordinate-book.md)). The agent writes the listing with them and a person approves it. overlap then promotes it the one way it promotes anything: passes to the members it fits, and a link the host can share ([0035](0035-an-ai-social-agent-asking-first.md), item 4). The host may post the same listing on Luma, Partiful or anywhere else. An organiser who already lists elsewhere connects that calendar instead ([0036](0036-approve-a-source-for-asked-answers.md)). No organiser accounts or dashboards are built for now.
  7. **Nobody is paid to host, and no host pays.**

  [0002](0002-audience-and-v1-scope.md) keeps "plans members host" in v1. This says how hosting works and what comes first.

## Why it matters

The docs promise hosting ("post once, the right people get a pass") and the new stack has none: [design 0003](../design/0003-member-journey.md) lists it as round 6, not started. Before it is designed, someone has to say who the host is.

The obvious answer, that hosts post and overlap fills their plans, depends on people who don't exist yet. No organiser types an event in for a service with no members, and nobody knows how many members would volunteer. The products that pay hosts have had to cap and change their payouts, and the ones with no host leave six strangers at a table with nobody to say hello ([research 19](../../research/19-meta-irl-and-hosting-models.md)).

Hosting is also where [0025](0025-the-number-that-matters.md)'s number is won or lost. A plan overlap runs is the only kind where everyone present is a member, so a second plan with someone from the first can be arranged, not hoped for.

## Options considered

- **Open listings:** anyone posts (Meetup, Partiful, Meta's IRL). Needs organisers on day one and host checks that aren't decided; it is also the ground Meta holds.
- **Paid hosts** (Pie, RealRoots). Fills the calendar with money overlap doesn't have, and rewards sign-ups over turning up.
- **No host** (Timeleft, 222). The product owns the plan, which works on day one. Nobody is in charge on the night.
- **Members host, the agent helps.** What the docs imply today. Thin with few members, and the plan dies if the host doesn't come.
- **overlap runs the plan, a member greets** (chosen). Owns the plan as "no host" does, and adds a person who says hello and can be swapped the same day.

**The least needed to go ahead:** 3 still in (chosen, the number [0031](0031-pass-rules-tap-ignored-counts-english.md) uses for showing a count); 2; or never call a plan off.

## Evidence

- Pie pays hosts in capped gift-card points and counts a plan only at 2 "yes" RSVPs; in 2024 it paid US$5 to 10 in cash per RSVP. [V], Pie's page and TechCrunch.
- RealRoots pays guides US$20 to 25 an hour and charges members about US$289 for a run of weeks with the same group. [V] for the pay, [S] for the price.
- Timeleft's table changes every week, and reviewers report tables that depend on one person and one where nobody else came. [S], reviews.
- Free events of 10 to 49 people lose a median of about 37% of those who said yes. [S], one vendor's data on about 1,070 events.
- About 50 hours together to become a casual friend. [V] in [research 10](../../research/10-friendship-loneliness-and-landscape.md).
- 50 members over 20 plans is 2 to 3 each; over 5 it is 10. [I], [research 15](../../research/15-product-review.md).
- All of the above with sources: [research 19](../../research/19-meta-irl-and-hosting-models.md). Its comparison of the five models is desk work; no member has tried any of them.
- How many members say yes to greeting, or offer to host: [?], nothing found. That someone waiting for you makes you show up: [I], [research 12](../../research/12-product-mechanics.md).
- That an organiser will use overlap for a listing while it has few members: [?]. What they get on day one is the written listing, not the audience. [I]
- The owner asked on 2026-12-01 for the hosting side to be researched and the better option chosen, and on 2026-12-02 for overlap to help hosts create listings and promote them. Item 6 first said the organiser form would not be promoted; that was changed.

## Consequences

- **Two parked ideas are taken up:** "A few standing plans for the pilot" and "A group that meets for a run of weeks" leave the [backlog](../../research/backlog.md). [0028](0028-pilot-gate-and-order-of-v1.md) stays rejected: this sets no pilot gate and no build order.
- **Someone has to pick the places.** A person does, during the pilot. Booking a table is inside [0022](0022-find-events-and-stay-in-the-chat.md)'s free RSVPs; anything that costs money is not.
- **The greeter ask, "still in?" and "it's off" are new texts** in `packages/shared/src/copy.ts`. Each is about a plan the member said yes to; whether they need the closing line is one more question for the lawyer ([0023](0023-texting-in-canada.md)).
- **`PassWorkflow` gains three paths:** the morning question, "can't make it" (already owed by 0031), and the plan being called off.
- **Rule 1 needs one more line.** Offering "the same plan next week" to those who came tells each of them who was asked. It may say people from last time are invited, never who said yes. A member who reported or blocked another is never offered the same session ([0024](0024-introductions-both-say-yes.md)).
- **A greeter is a member, so [0018](0018-safety-before-launch.md) already covers them.** Host checks for outside organisers stay an [open question](README.md#open). Until it is answered, an outside organiser's plan is a group plan in a public place and a person approves each one.
- **"Promotes" means passes, never a list.** A host's plan goes to the members it fits, inside the weekly limit (rule 7). There is no page of listings to browse and no paid placement.
- **Three numbers to log from the first plan:** how often a member agrees to greet, the share of yeses who come, and 0025's number.
- **Hosting gets its design doc** before any of it is built, as round 6 of design 0003 or a design of its own.
- **Parked on acceptance:** venues paying for the people overlap brings, as 222 does, is in the backlog under Pricing.
- `docs/architecture.md` (the Hosting row and section 2) and `CLAUDE.md`'s rule 1 were updated on acceptance.
