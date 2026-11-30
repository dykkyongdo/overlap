# 0024 Introductions: both say yes, and a report also blocks

- **Status:** Accepted
- **Date:** 2026-11-10
- **Amended:** 2026-11-29, with the owner, before [design 0004](../design/0004-safety.md): rule 2's "from that moment" holds when overlap introduced the two, so the server knows who was reported. For anyone else (someone met at a plan, whose name overlap never gave), the member says which plan and describes the person, and the block starts when the owner identifies them in the inbox.
- **Decision:** Four rules, added to [0018](0018-safety-before-launch.md):
  1. **Both say yes first.** Each person gets their own pass with no name in it. Each learns the other's first name and the meeting point only when both have said yes. A no is never reported to the other person.
  2. **A report also blocks.** Once A reports B, the two are never matched to the same small plan or introduced again, from that moment, before anyone has reviewed the report.
  3. **Reports have a category:** made me uncomfortable, harassment, didn't show, felt unsafe, other. "Felt unsafe" reaches a person the same day.
  4. **A report protects at once and punishes nothing by itself.** The only automatic effect is rule 2, which costs the reported person nothing and gives them no status. A warning, a pause or a removal is always a person's decision, made after reading the report and any relayed texts between the two. One report with no evidence is a note. Reports a member makes are counted as well as reports against them. No member ever sees that another was reported, and a removal can be appealed.

  Rule 4 replaces the line in [0018](0018-safety-before-launch.md) that REPORT pauses the reported person's passes until a person has looked.

  One-to-one introductions stay available from a member's first day, as in [0002](0002-audience-and-v1-scope.md). Selfie or ID verification stays out of v1.

## Why it matters

[0002](0002-audience-and-v1-scope.md) puts one-to-one introductions in v1, between strangers in an open city with no shared school or workplace behind them. The tempting shortcut when building introductions is to send the second person a pass that names the first; this rules it out before any of it is built. And a report that pauses someone automatically can be used against a person who did nothing wrong.

## Options considered

- **Double opt-in, a report blocks, a person decides any penalty** (chosen).
- **The same, plus groups before one-to-one:** a one-to-one introduction only after a member has been to one group plan. Recommended in the draft, because the products that meet strangers in person lead with groups. Not chosen by the owner on 2026-11-10, "for now". The guard on one-to-one introductions is then 0018's public-place rule and the rules above. Revisit if reports point at one-to-one meetings.
- **An automatic pause on any report** (0018 as first written), or on "felt unsafe" only until the same-day review. Protects fastest, but one false report takes a member out. Not chosen.
- **One-to-one with selfie or ID verification.** The strongest protection, but cost and friction per member. Revisit before dating ([backlog](../../research/backlog.md#dating)).
- **No one-to-one in v1.** Safest, but drops a kind 0002 promised.

## Evidence

- Timeleft: groups of about six, no contact details beforehand, and "you'll never be placed with them again" after a report ([research 08](../../research/08-friend-apps-and-safety.md)). [V], as Timeleft describes itself.
- 222 uses small groups with no in-app messaging; Bumble For Friends does one-to-one and verifies by selfie. [S]
- Ditto does one-to-one without chat, inside a closed pool: a school email, same campus, on-campus cafés ([research 14](../../research/14-instinct-and-ditto.md)). [V] from its site. overlap has no such pool. [I]
- The double opt-in introduction is the norm in professional introductions ([research 12](../../research/12-product-mechanics.md)). [S]
- That these measures reduce harm is each company's claim; no independent evidence was found. [?]
- How often reports are false: not researched. [?]

## Consequences

- Matching reads reports as well as blocks, in SQL in the shared matching code ([0007](0007-agent-claude-with-tools.md)).
- An introduction is two passes that each wait for a yes; the workflow releases first names only when both are in. A declined introduction ends quietly for both.
- `reports` gains a category, by migration. REPORT stays a fast-path word; the category is asked in the next text.
- A day-after answer such as "not great" or "uncomfortable" goes to review ([0020](0020-reply-handling.md) already sends sensitive replies to a person).
- Graduated responses (note, warning, pause, removal) are written into the admin runbook, not the code.
- A false report can still separate two people, and nothing more. A one-off claim about a one-to-one meeting with no texts to read can't be settled either way; the outcome is separation with no penalty for either person.
- Between a real "felt unsafe" report and the same-day review, the reported person can still receive passes and introductions to other members. That gap is the cost of rule 4.
- The admin's view of a report shows how many reports that reporter has made, next to the reports against the other person.
- Host checks for outside hosts' plans stay open.
