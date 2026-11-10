# 12 Product mechanics: no-shows, introductions, the first week (November 2026)

- **Date:** 2026-11-10
- **Question:** What does outside evidence say about the moments that decide whether overlap works: a yes turning into showing up, introducing two strangers, and the first texts a new member gets?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open. Evidence here is thin and mostly from vendors; treat numbers as rough.

## A yes is not a show

- **Free events lose more people.** An analysis of check-in data from 195 events found a ~20% median no-show rate: ~28% for free events, ~17% for paid. Other sources claim 40–60% for free tickets [S] ([summary of sources](https://www.ticketfairy.com/blog/reducing-no-shows-at-festivals-ensuring-ticket-buyers-actually-attend)).
- **Reminders help, by how much is unclear.** A vendor reports 18–25% no-shows with no reminders and 12–16% with a confirmation and a reminder [S] ([Ticket Spot](https://ticketspotapp.com/blog/automated-reminders-reduce-no-shows)); one review says the best-controlled study found about one percentage point per reminder [S]. No peer-reviewed event study found [?].

**For overlap** [I]:

- Expect one in four or five yeses to free plans not to show. The day-after "how was it?" needs a "didn't make it" answer that's easy to give and carries no shame; it's data, not a strike.
- The day-before reminder (already in `PassWorkflow`) is the cheapest lever. Making it a question ("Still on for tomorrow?") gives a reason to reply, lets people drop out early, and frees the spot for someone else or tells a "walk in together" partner in time.
- **Someone waiting for you is the strongest reason to show up** [I, not measured]. The "go with someone new" pairing is also a no-show tool; protect it by telling the partner quickly when one person drops.
- Track yes → showed separately from yes rate. It's the step between the pass and the second-plan metric.

## Introductions: both say yes first

- The **double opt-in introduction**: the connector checks with each person privately before introducing them, so nobody has to decline in public [S] ([Fred Wilson, AVC](https://avc.com/?p=1552)). It's the norm in investor and professional intros.
- overlap's introductions ([0002](../docs/decisions/0002-audience-and-v1-scope.md), [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md)) map onto this directly [I]:
  1. Each person gets their own pass ("someone else new is going to the Thursday run, want to walk in together?") with no name.
  2. Only when **both** say yes does each learn the other's first name and the meeting point.
  3. A no is never reported to the other person; they just hear nothing, or "it didn't work out this time".
- That is already the shape of "fit, not facts". Worth writing down as a rule before introductions are built, because the tempting shortcut is to send the second person a pass that names the first.

## The first week

- From [note 10](10-friendship-loneliness-and-landscape.md): adults need ~50 hours together for a casual friendship, mostly unstructured time, and people moving closer double or triple their time within three weeks [V].
- From [note 09](09-event-sources-vancouver.md): with no hosts yet, overlap's own plans will be thin at launch.

**For overlap** [I]:

- **The first pass should come fast.** A sign-up that hears nothing for a week has nothing to remember overlap by. Outside listings ([0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) step 1) are what make "something within 48 hours" possible.
- **The first pass should be low-stakes:** a group, public, with a "walk in together" option, not a one-to-one ([note 08](08-friend-apps-and-safety.md)).
- **Recurring over one-off** for a member's first plans, so the second plan can be the same people.
- The 2-passes-a-week cap stays; the question is which two. A first-week member is the case for spending both.

## Metrics worth logging from the first pass

All countable from `passes` and `messages` without new tables [I]:

| Step | Count | Why |
| --- | --- | --- |
| Approved → sent | passes sent / approved | Blocked by quiet hours, the weekly cap or a late approval |
| Sent → yes | accepted / sent | Does the reason land |
| Yes → showed | day-after answers other than "didn't make it" / accepted | No-shows |
| Showed → second plan | members with a second accepted pass within 30 days | The north star |
| Second plan with someone from the first | as above, sharing a plan with someone from the first | The sharper version (note 10) |
| Time to first pass | first pass sent − sign-up | First week |
| Stops | STOPs / members, and which text came just before | What drives people away |

## Fed into

- [design 0001](../docs/design/0001-ask-get-a-pass-go.md): the reminder as a question, a "didn't make it" feedback value, the metrics.
- [0002](../docs/decisions/0002-audience-and-v1-scope.md) and [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md): double opt-in for introductions.
- The pilot metrics in [`infra/SETUP.md`](../infra/SETUP.md).
