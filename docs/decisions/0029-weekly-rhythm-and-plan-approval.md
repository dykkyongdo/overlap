# 0029 A weekly rhythm, and approving plans instead of each asked-for option

- **Status:** Accepted
- **Date:** 2026-11-11
- **Amended:** 2026-12-02, by [0036](0036-approve-a-source-for-asked-answers.md): for an answer a member asked for, a person may approve a plan's source once instead of each plan. Item 2 otherwise holds. The consequence that a live search of an outside source waits for a person now holds for any source a person hasn't approved.
- **Decision:** Four things:
  1. **Unasked passes go out on one day a week: Tuesday at about 6 pm,** local time. Not on that rhythm: reminders, day-after questions, and anything a member asked for. A plan that appears after Tuesday and happens before the next one may go out on another day, with a person's approval and inside the weekly limit.
  2. **A person approves the plan, not each asked-for option.** When a member asks ("anything Saturday?"), options drawn from plans a person has already approved go out at once. Unasked passes and every introduction still wait for a person, as now.
  3. **Approvals happen at set times,** twice a day, and the first reply says when to expect an answer.
  4. **"Felt unsafe" gets an instant fixed reply** with the emergency number, before a person reads the report.

  Item 2 changes the pilot rule that a person approves every pass, and the matching line in [0020](0020-reply-handling.md).

## Why it matters

The owner is in the path of everything a member waits for. A member who asks "anything tonight?" and hears back the next morning has learned that asking doesn't work. And the docs disagree on what happens today: [design 0002](../design/0002-find-coordinate-book.md)'s story sends three options within seconds, while [0022](0022-find-events-and-stay-in-the-chat.md) says found plans go through "the same review by a person".

The rhythm matters for a second reason. Matching member by member, whenever something fits, scatters people across plans. Matching once a week, plan by plan, can put several members in the same one, which is what [0025](0025-the-number-that-matters.md)'s number needs.

## Options considered

**When unasked passes go out:**

- **One day a week** (chosen). One approval sitting. Matching works per plan. Members learn when to expect overlap, and silence on other days is calm, not absence.
- **Whenever something fits** (today). The freshest match, but approval never ends and members land in different plans.
- **Once a day.** In between; little gain over weekly at pilot size.

**Which day:** Tuesday at about 6 pm (chosen), early enough to plan for Thursday to Sunday; Sunday evening; or Thursday at noon. No evidence favours one, so it is a starting point to adjust in the pilot.

**A plan the rhythm would miss:** may go out on another day, with approval (chosen); or never, keeping the rhythm strict.

**What a person approves when a member asks:**

- **The plan, once** (chosen). The person checks that the plan is real, public and welcoming when it's added. Options from those plans go out at once, each with a reason that passes the rule checks in [0026](0026-evals-and-cost-cap.md).
- **Every option** (how 0022 reads). The safest, and the reason sentence is always read by a person. But an answer to a question arrives hours late.
- **Nothing.** Fastest. Not for the pilot: an unapproved outside plan can be anything.

**"Felt unsafe":**

- **An instant fixed reply, then a person the same day** (chosen). The words are fixed, so no model is involved and it works when the agent is down.
- **A person only** (today, [0024](0024-introductions-both-say-yes.md)). One operator can't promise that at 2 am.

## Evidence

- Ditto sends one match a week at a fixed time: "Check your iMessage at 7pm". [V] from its site, in [research 14](../../research/14-instinct-and-ditto.md), which flagged a weekly rhythm as worth testing.
- Design 0002's story and 0022's consequence disagree on approval. [V] ([research 15](../../research/15-product-review.md))
- What a person does during the pilot today: every pass and introduction, unclear replies, reports, a daily read of every thread, about 20 plans a week. [V], from 0020, 0024 and design 0002.
- That a weekly rhythm raises the share of passes that get a yes, or that waiting hours for an answer drives members away: [I], not measured.
- That a reason written without a person reading it stays inside "fit, not facts": rests on 0026's rule checks, which aren't built. [?]
- The owner's choices on 2026-11-11: all four parts, Tuesday at about 6 pm, and the exception for a plan that would be missed.

## Consequences

- **The weekly limit is unchanged:** at most 2 unasked passes in any 7 days ([0006](0006-one-pass-for-everything.md)). On one send day that means up to two together.
- **Plans gain an approved state** by migration, as the MVP's `pending` did. Only approved plans can be offered without a second look.
- **Passes record whether they were asked for** by migration. The weekly limit needs the same column to follow 0022; today the code counts every pass ([research 15](../../research/15-product-review.md), finding 3).
- **Matching for unasked passes becomes a scheduled workflow** per city, run before the send day, and its output is one approval list.
- **A live search of an outside source is not an approved plan.** Results from one (Ticketmaster, in design 0002) wait for a person.
- **The first reply changes** in `packages/shared/src/copy.ts`, from "I'll text you when I find something that fits" to one that says when.
- **A reason that names another person, or trips a rule check, still waits for a person** (0020).
- **The emergency reply needs its words settled,** including that overlap is not an emergency service. For the lawyer's session before launch.
- `docs/architecture.md`'s Calm and Review rules and `CLAUDE.md`'s rules 2 and 7 were updated on acceptance, and design 0002 §5 gained the answer.
