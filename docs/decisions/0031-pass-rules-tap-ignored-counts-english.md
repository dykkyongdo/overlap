# 0031 Passes: a tap counts, three ignored passes pause, a count may be shown, and v1 is English only

- **Status:** Accepted
- **Date:** 2026-11-11
- **Decision:** Four small rules:
  1. **A tap on the pass link is the member's answer.** No confirming text is asked for. The "You're in" text goes to the member's own phone, and a reply undoes it.
  2. **Three unasked passes in a row with no answer pause the unasked ones.** overlap asks once ("Still want these?"). Any reply starts them again. The member can still text overlap at any time and get an answer.
  3. **A pass may show how many members are in, at 3 or more, and never who.** For example "4 from overlap are in".
  4. **v1 is English only.** Sign-up says so, and the agent answers in English. STOP and ARRET both still work ([0023](0023-texting-in-canada.md)).

## Why it matters

Each closes a gap found in [research 15](../../research/15-product-review.md). A forwarded link was an open question in the [index](README.md#open). Nothing stopped passes going for months to someone who never answers, which is neither calm nor safe if the number has a new owner. "Fit, not facts" forbade saying who is going and was silent on how many. And no language was decided, while the code that cleans a text deletes every non-Latin letter.

## Options considered

**A tap on the link:**

- **Accept it** (chosen). One tap from a text, and the member hears about it on their own phone.
- **Tap, then confirm by text.** Safer, at the cost of an extra text and an extra step on every web yes.
- **Text replies only.** No forwarding risk, and no one-tap yes.

**Ignored passes:**

- **Pause after 3** (chosen). At two a week that is about two weeks of silence.
- **Pause after 5.** More patience, about three weeks.
- **No rule.** Keep sending inside the weekly limit until they say stop.

**Counts:**

- **Allowed at 3 or more** (chosen), in the text or on the pass page.
- **On the pass page only.**
- **No counts.** The simplest reading of rule 1.

**Language:**

- **English only** (chosen).
- **English and French.** The agent answers in either; reasons and rule checks need French cases.
- **Any language.** Texts in other scripts fit 70 characters a segment, not 160, and the person approving may not be able to read the pass.

## Evidence

- The MVP's design lists "no 'who's going' to persuade people to say yes" as the cost of fit, not facts. [V], [design 0000](../design/0000-mvp.md).
- `smsSafe` in `packages/shared/src/copy.ts` deletes every character outside a short list, so a reply in another script would arrive empty. [V], read on 2026-11-11.
- One character outside the basic set cuts a segment from 160 characters to 70. [V], the comment in the same file.
- That a count makes a yes more likely, and that three is the right number of ignored passes: [I], not measured.
- How often phone numbers are reassigned in Canada: [?], not researched.
- The owner's choices on 2026-11-11.

## Consequences

- **The open question about a forwarded pass link is closed.** Undoing a yes needs the "can't make it" path that `PassWorkflow` doesn't have yet ([research 15](../../research/15-product-review.md), finding 5).
- **The pause is its own marker, not `people.status = paused`.** Today the send activity skips anyone who isn't `active`, so that status would also stop replies to a member who texts in. [V]
- **Only unasked passes count toward the three.** `passes` has to record whether a pass was asked for, the same column [0029](0029-weekly-rhythm-and-plan-approval.md) needs.
- **The "Still want these?" text is unasked,** so it carries the closing line a pass does ([0023](0023-texting-in-canada.md)). It lives in `packages/shared/src/copy.ts`.
- **A count is worked out by the server** from accepted passes, never written by the model. Below 3 nothing is shown. In a small pilot a member may still guess who the three are; that is the cost accepted here.
- **Rule 1 gains a line:** a count is allowed, a name never is.
- **The golden set ([0026](0026-evals-and-cost-cap.md)) gains a text in another language.** The agent replies in English that it only works in English for now.
- **`smsSafe` still has to stop deleting letters:** venue and plan names carry accents ([research 15](../../research/15-product-review.md), finding 2).
- **More languages are parked** in the [backlog](../../research/backlog.md#more-languages).
- `docs/architecture.md` and `CLAUDE.md`'s rules 1 and 7 were updated on acceptance.
