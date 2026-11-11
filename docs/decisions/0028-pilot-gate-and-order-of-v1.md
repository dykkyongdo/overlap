# 0028 The pilot gate, and the order v1 is built in

- **Status:** Rejected (2026-11-11)
- **Date:** 2026-11-11
- **Outcome:** The owner turned this down on 2026-11-11: all of v1 is built before the first member, in the order of the design docs (slice 1, safety, then [design 0002](../design/0002-find-coordinate-book.md)). The file is kept for its history. The idea of a few standing plans is parked in the [backlog](../../research/backlog.md) for when the pilot is planned.
- **What was proposed:** Three things:
  1. **The pilot gate.** The first real members come in when these work end to end: one member asking and getting a pass ([design 0001](../design/0001-ask-get-a-pass-go.md)); safety ([0018](0018-safety-before-launch.md), [0024](0024-introductions-both-say-yes.md)); sign-up with consent and the 18+ line ([0023](0023-texting-in-canada.md)); the pass page; and three paths after a yes: "can't make it", "it's full", and "the plan was cancelled".
  2. **The pilot's shape.** About 50 members in central Vancouver. About 5 standing weekly plans across 3 kinds of activity, hosted by overlap or by an organiser who agreed. One of the five is a first-timers plan that every new member is offered at sign-up.
  3. **The order after the gate.** First, small groups overlap puts together: the same 4 to 6 members, 3 or 4 weeks running. Then, each when the pilot shows a need for it: walking in together, outside events, the relayed thread, booking, one-to-one introductions, the calendar.

  Nothing leaves v1. [0002](0002-audience-and-v1-scope.md) and [0022](0022-find-events-and-stay-in-the-chat.md) stand; this sets what comes first.

## Why it matters

No doc says when the first real member arrives. v1 holds six kinds, outside events, a relayed thread, browser booking and a calendar connector, and sign-up, the web app, communities, hosting and introductions have no build plan yet. Without a gate, the first member waits for all of it, and the parts built last rest on guesses that only members can test.

The order also decides whether [0025](0025-the-number-that-matters.md)'s number can move. It needs two members at the same plan twice. That takes density, and a pilot of a few dozen people has very little.

## Options considered

**The gate:**

- **A small gate, then the rest in order of evidence** (recommended). Members arrive sooner, and what they do decides what's built next. The cost: the pilot shows only part of what 0002 describes.
- **All of v1 before the first member** (where the docs point today). Nothing half-built reaches a member. But the thread and the booking rest on an unmeasured guess, and the owner builds them before learning whether a pass gets a yes.
- **Run the Vercel MVP as the pilot now.** Rejected in [0001](0001-build-it-right.md); not reopened here.

**The pilot's plans:**

- **A few standing weekly plans** (recommended). Fewer plans means more members in each, and a weekly plan is where the same people meet again.
- **Many one-off plans**, as in [design 0002](../design/0002-find-coordinate-book.md) M1 ("20 real Vancouver plans"). More choice, so more passes get a yes. But members rarely share a plan, so the number reads zero for reasons that have nothing to do with the product.

**What comes after the gate:**

- **Small groups first** (recommended). Everyone at the table is a member, so a second plan with someone from the first is reachable by design. It needs no event source and no partner.
- **Outside events first** (the order of design 0002). An answer always exists for "anything this weekend?". But a concert holds one or two members among hundreds of people.
- **One-to-one first.** The most valuable kind, with the most safety work and the least evidence.

## Evidence

- 50 members saying yes about once a week over 20 plans is 2 to 3 members per plan; over 5 plans it is 10. [I], arithmetic ([research 15](../../research/15-product-review.md)).
- "Plans fall apart in the back-and-forth" is "[I], not measured. The pilot's day-after answers can test it." [V], from [0022](0022-find-events-and-stay-in-the-chat.md)'s own evidence.
- "Host a few simple, repeating plans yourself… Repeating plans are what the came-back number measures." [V], `infra/SETUP.md`.
- About 50 hours together to become casual friends; time spent hanging out counts most (Hall, 2018). [V] in [research 10](../../research/10-friendship-loneliness-and-landscape.md).
- The first pass should come within 48 hours, be low-stakes and in a group. [I] in [research 12](../../research/12-product-mechanics.md).
- Every product that meets strangers in person leads with groups. [S] in [research 08](../../research/08-friend-apps-and-safety.md).
- Timeleft's blog concedes it gives no built-in reason to see the same people again; newer products sell groups that keep meeting. [S], marketing pages ([research 15](../../research/15-product-review.md)).
- That a group meeting 3 or 4 weeks running turns into friends more often than a one-off: [I]. No retention data was found. [?]

## Consequences

- **By the tagging rule, the pilot gate is `v1.0.0`** (the first real member). The rest of what the docs call v1 ships as later versions. The docs' word "v1" then needs a second look, so it doesn't mean two things.
- **Design 0002's M2 to M6 wait** for pilot data: event import, the thread, booking and the calendar. Its M1 changes from 20 plans to the 5 standing ones.
- **New build plans are needed** before the gate: sign-up and the pass page (rounds 2 and 4 of [design 0003](../design/0003-member-journey.md) draw them), and the three paths after a yes. After the gate: small groups.
- **The three paths after a yes are code changes** to `PassWorkflow`: a way to drop out after saying yes, a capacity check when someone says yes, and a text to everyone in when a plan is cancelled ([research 15](../../research/15-product-review.md), findings 4 and 5).
- **The first-timers plan costs the owner a few hours every week,** in person. In return the owner meets every pilot member.
- **One-to-one introductions aren't in the pilot.** [0024](0024-introductions-both-say-yes.md) keeps them open from a member's first day; that holds from the day they're built. Until then no member is introduced one-to-one.
- **"Anything this weekend?" gets a thinner answer** during the pilot: the standing plans, or an honest "nothing yet" and a request that keeps looking, as in design 0001.
- **The pilot's thresholds are set before it starts:** what share of yeses, shows and second plans counts as working. 0025 doesn't set them.
- On acceptance, `docs/architecture.md` gains the gate and the order.
