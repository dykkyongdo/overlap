# 0027 The look: the ticket, with City signal's structure

- **Status:** Accepted
- **Date:** 2026-11-10
- **Accepted:** 2026-11-30, by the owner, when the sign-up page was built in this look (design 0004, S3.2). The 3 to 5 people in the audience haven't seen the mockup yet; what they say can still change it, by a new decision.
- **Decision:**
  1. overlap's v1 look is **the MVP's ticket look with the structure of the "City signal" direction**: the mix drawn in [`design/mockups/00-directions.html`](../design/mockups/00-directions.html), first column.
  2. **Kept from the ticket:** warm off-white and ink; harbour, ochre and plum; the three overlapping circles; the sky that follows the plan's hour; the pass as a ticket with a perforation and a date stub; the reason as the pass's headline.
  3. **Taken from City signal:** a heavier, tighter headline; small sign-style labels in a monospace face; the plan's facts in a grid under a hard rule; "how it works" as a line with stops.
  4. **Left out of City signal:** the yellow blocks, capitals for headlines and buttons, the barcode and boarding-card frame, square corners.
  5. Typefaces: Bricolage Grotesque (headlines), Instrument Sans (text), Overpass Mono (labels).
  6. This replaces the earlier MVP note "keep the original visual design" in the [decision log](README.md).

## Why it matters

Every member-facing page in v1 is designed in this look ([design 0003](../design/0003-member-journey.md)). Changing it later means redrawing all of them. Texts aren't affected: they arrive in the member's own Messages app, where only the words carry the brand.

## Options considered

All five are drawn side by side on the same three screens (landing hero, the pass, a conversation) with identical words.

- **The mix** (chosen). The owner liked the ticket most and City signal second, and asked for a mix.
- **Ticket, unchanged.** The MVP's look. Warm, but its facts are a plain list and its labels are quiet.
- **Note from a friend.** Letter paper, a serif voice, the member's words highlighted. Can feel precious.
- **City signal, whole.** Signal yellow, capitals, a boarding card. Clear, but loud next to the calm rule, and it can read as a transit agency.
- **Evening out.** Dark and warm. Suits an evening plan better than a 9 am run.

## Evidence

- The owner's pick on 2026-11-10, after seeing all four and then the mix. [V]
- "Earlier redesigns were liked less than the original" (MVP decision, 2026-10-14). [V] in the decision log; who was asked isn't recorded. [?]
- That a ticket can read as a paid event, and that yellow and capitals read as loud: [I], not tested with anyone outside.

## Consequences

- `packages/web` takes its colours from the MVP's `globals.css` tokens and adds one typeface, Overpass Mono, for labels.
- The pass component gains the facts grid and loses the `What / Where / Host / Cost` list.
- There is no dark version. Pages set every colour themselves.
- Nobody outside has seen it. A look test with a few people in the audience is worth doing before launch; park it in `research/backlog.md` if it isn't done in this round. **2026-11-11:** the owner keeps this decision Proposed until 3 to 5 people in the audience have seen the mockup; the design rounds continue in this look meanwhile.
- The MVP (`packages/app`) is not restyled.
