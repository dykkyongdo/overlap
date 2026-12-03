# 0035 overlap is an AI social agent, and asking comes first

- **Status:** Accepted
- **Date:** 2026-12-01
- **Accepted:** 2026-12-02, by the owner. Items 1 to 4 and 6 are built in [design 0005](../design/0005-finding.md).
- **Decision:** Six things:
  1. **overlap describes itself as an AI social agent, and leads with asking.** The first thing anyone hears is "text it what you feel like doing, and it finds the thing". Finding plans is the same job Meta's IRL app does, done by an agent that knows the member. Introductions are not the headline: they are what overlap offers after a member says yes to a plan ("want someone to walk in with?"). The six kinds in [0002](0002-audience-and-v1-scope.md) stay.
  2. **A standing ask.** A member can say "tell me when there's a climbing night" and overlap keeps it until they drop it. At most 3 per member. What it finds counts as asked for ([0022](0022-find-events-and-stay-in-the-chat.md)), with at most one text a week per standing ask.
  3. **A reason may use how the last plan went.** "Smaller than last time, since you said that one was loud." Only the member's own answers, and inside [0030](0030-sensitive-words-and-hard-limits.md)'s rule on sensitive words.
  4. **A pass a member can forward.** A member who is going gets a link to send to a friend. It shows the plan's facts and how to join overlap, never the member's reason or who else is in. overlap texts nobody who hasn't signed up.
  5. **Not copied from IRL:** a map, a list to browse, public "interested" lists, following as a feed, and a standalone app. These stay non-goals.
  6. **overlap sits on top of the listing platforms.** It does not try to be the catalogue. The agent finds events on them, as [0022](0022-find-events-and-stay-in-the-chat.md) decided, through what each one allows: feeds, calendars an organiser connects (Luma, Meetup), and Ticketmaster for concerts. No scraping, and a member is never asked to paste a link. IRL becomes one more source if Meta opens a way to read it.

## Why it matters

Meta is reported to be launching an app that lists every local event, free, fed by Facebook and Instagram ([research 19](../../research/19-meta-irl-and-hosting-models.md)). Once it is in Canada, knowing what's on is worth nothing by itself, and "how is this different from IRL?" becomes the first question from members, the press and investors.

overlap has been an agent since [0004](0004-two-way-agent.md) but describes itself as something that sends passes. The answer to Meta is already built: one plan picked for one person, with a reason in their own words, and nothing to open. This decision says so, and adds the three small things a browse app has that an agent should match in its own way.

## Options considered

**What overlap leads with:**

- **Asking** (chosen). Easy to explain, fits everyone, and is already how slice 1 works.
- **Introductions.** The thing IRL lacks most. But "meet strangers" is a hard first sentence, and three texting agents already lead with it ([research 19](../../research/19-meta-irl-and-hosting-models.md)).
- **No change:** "plans and groups that fit you".

**Following a venue or a kind of event:**

- **A standing ask** (chosen). The same value as following, as one text when something comes up.
- **An ask that lasts 14 days at most** (today, [design 0001](../design/0001-ask-get-a-pass-go.md)).
- **A list of follows on a page.** A feed by another name.

**Going with friends:**

- **A link the member forwards** (chosen). The member chooses who sees it, and overlap sends nothing.
- **overlap texts the friend.** Not without that person's consent ([0023](0023-texting-in-canada.md)).
- **Nothing.** overlap stays for people who come alone.

## Evidence

- What IRL does, its date and its data: [S], small news sites repeating one report; the App Store listing was not read. Launch countries: [?]. ([research 19](../../research/19-meta-irl-and-hosting-models.md))
- Series, Boardy and Buddito introduce people one to one by text; none runs group plans. [V] for what each site says, same note and [research 15](../../research/15-product-review.md).
- Today a member has one open request, which ends within 14 days. [V], [design 0001](../design/0001-ask-get-a-pass-go.md).
- Hard limits such as "free only" are already server rules. [V], [0030](0030-sensitive-words-and-hard-limits.md).
- That leading with asking wins more sign-ups than leading with introductions, and that a forwarded pass brings in friends: [I], not measured.
- What each platform lets overlap read: Luma any public calendar through its iCal feed ([V], [research 20](../../research/20-reading-listing-platforms.md)), Meetup only a signed feed link from a logged-in person ([V], same note), Eventbrite no public search, Ticketmaster concerts with a clause on revenue still to ask about. [S], [research 09](../../research/09-event-sources-vancouver.md). Whether IRL will have any way to read it: [?].
- The owner's direction on 2026-12-01: do what IRL does as an AI social agent, and don't lead with introductions. On 2026-12-02: sit on top of the listing platforms, and let the agent find the events instead of members pasting links.

## Consequences

- **The landing page, sign-up and How it works change their first lines** ([design 0003](../design/0003-member-journey.md)). No product behaviour changes with them.
- **A standing ask is not the open request of design 0001.** It needs its own row and its own limit of 3, and it doesn't expire. "Drop the climbing one" ends it, and STOP ends them all.
- **Standing asks send outside the Tuesday rhythm** ([0029](0029-weekly-rhythm-and-plan-approval.md)), as asked-for answers do. The once-a-week cap per ask is what keeps rule 7 true, and it is a server rule.
- **The forwarded link is not the member's pass link.** A tap on it answers nothing ([0031](0031-pass-rules-tap-ignored-counts-english.md)), it carries no reason, and it stops working when the plan is over.
- **Rule 1 holds without change:** the friend sees the plan, never the member's words.
- **The golden set ([0026](0026-evals-and-cost-cap.md)) gains cases:** a standing ask saved, a fourth refused, one dropped, and a reason that uses last time's answer without a sensitive word.
- **Matching for a standing ask depends on the catalogue.** It is as good as the plans overlap may offer, which is what [0036](0036-approve-a-source-for-asked-answers.md) is about.
- **What the agent finds on a platform is up to that platform.** Luma's calendars are open to read; Meetup and Eventbrite show only what an organiser shares, so organisers connecting a calendar still matters; that is item 6 of [0037](0037-hosting-overlap-runs-the-plan.md).
- `docs/architecture.md` (sections 1 and 2) and `CLAUDE.md`'s first paragraph were updated on acceptance.
