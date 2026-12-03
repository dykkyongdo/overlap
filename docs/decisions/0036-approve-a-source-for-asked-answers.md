# 0036 A person approves a source once, for answers a member asked for (amends 0029)

- **Status:** Accepted
- **Date:** 2026-12-01
- **Accepted:** 2026-12-02, by the owner. Built in [design 0005](../design/0005-finding.md).
- **Decision:** A person can approve a **source** of plans, not only a single plan. A source is one named feed or calendar: the city's, the library's, a venue's, or one an organiser connected. Plans that come from an approved source may be offered at once **in answer to a member's question or standing ask** ([0035](0035-an-ai-social-agent-asking-first.md)), with no second look. Three limits:
  1. **Unasked passes and every introduction still wait for a person,** plan by plan, as now.
  2. **A plan a member or an organiser types in is never a source.** Each one is approved by itself.
  3. **A person reads what went out.** Once a day, the list of plans offered from approved sources; a source or a plan can be switched off in one action.

  This amends item 2 of [0029](0029-weekly-rhythm-and-plan-approval.md), which has a person approve each plan, and its consequence that a live search of an outside source waits for a person.

## Why it matters

[0035](0035-an-ai-social-agent-asking-first.md) makes "ask and it finds the thing" the headline. An agent can only answer from what it may offer, and today that is what one person approved by hand: about 20 plans a week ([design 0002](../design/0002-find-coordinate-book.md)). A member who asks three times and hears "nothing for that" stops asking, and the app they compare overlap to lists every event in the city.

0029 already moved approval from each option to each plan, for the same reason. This is the next step along the same line, and it stops where the risk starts: anything overlap sends unasked, and anything that puts two members together.

## Options considered

- **Approve each plan** (today, 0029). The person checks that each one is real, public and welcoming. Safe, and capped at what one person can read.
- **Approve a source, and read what went out** (chosen). The check is on who publishes, and a daily read catches the odd plan that shouldn't be offered.
- **Approve a source, no daily read.** Less work, and a bad plan is found only when a member complains.
- **Approve nothing.** Not for the pilot: 0029 turned this down, and an unapproved plan can be anything.

## Evidence

- The owner adds about 20 plans a week by hand in the pilot. [V], [design 0002](../design/0002-find-coordinate-book.md), section 2.
- **Few sources exist to approve.** Only 1 of 24 Vancouver venues surveyed publishes a feed; the city, the library and community calendars do. [V] for the survey, [S] for the feeds, same design and [research 09](../../research/09-event-sources-vancouver.md). So this widens the catalogue by a few feeds and by connected organisers, not to anything like Meta's.
- **Luma calendars are sources too.** Every public Luma calendar and its Vancouver city page has an iCal feed that needs no key: 13 events on the city feed and 73 on one calendar, fetched on 2026-12-02. [V], [research 20](../../research/20-reading-listing-platforms.md). Meetup's feeds need a signed link from a logged-in person. [V], same note.
- Ticketmaster's terms want calls "primarily in response to direct user actions", which an asked-for answer is. [V], same design. Whether Ticketmaster counts as one source to approve is the owner's call.
- A plan's description is text from outside and may carry instructions. [I], [research 11](../../research/11-building-the-agent.md); one golden case covers it ([0026](0026-evals-and-cost-cap.md)).
- That a reason written without a person reading it stays inside "fit, not facts" rests on 0026's rule checks. [?], as in 0029.
- That members leave after empty answers: [I], not measured.
- It was proposed on 2026-12-01 as what 0035 needs; the owner accepted it on 2026-12-02. Whether Ticketmaster or a live web search counts as one source was not decided then.

## Consequences

- **Sources become rows,** with an approved state, who approved it and when, by migration. A plan records which source it came from; [0022](0022-find-events-and-stay-in-the-chat.md) already gave plans a source.
- **"Approved" on a plan now has two origins:** a person looked at it, or its source is approved. Only the first kind may go out unasked.
- **Hard limits and blocks apply as before** ([0030](0030-sensitive-words-and-hard-limits.md), [0018](0018-safety-before-launch.md)); they are checked in SQL whatever the source.
- **A plan from a source can be wrong for overlap** (an 18+ night, a private event listed by mistake). The daily read is the control, and it adds to the owner's hours ([research 15](../../research/15-product-review.md), section 3).
- **The inbox ([design 0004](../design/0004-safety.md)) gains two things:** the list of sources, and the day's offered plans.
- **Rule 2 in `CLAUDE.md` and the Review rule in `docs/architecture.md` were updated on acceptance.** [Design 0005](../design/0005-finding.md) builds it.
- **If this is rejected,** 0035 still stands, with answers drawn from hand-approved plans only.
