# 0030 Sensitive words stay off the text, and hard limits are server rules

- **Status:** Accepted
- **Date:** 2026-11-11
- **Decision:** Three things, all before the first real member:
  1. **A text never names anything sensitive a member said.** Sensitive means: health and disability, mental health, sobriety and recovery, sexual orientation and gender identity, religion, ethnicity and immigration status, and money. The text carries a reason built from the plan's facts and the member's other words. The full reason, in their own words, is on the pass page. The same goes for how the text names the plan: a hike called "Sober Summits" is "an easy group hike" in the text, and has its own name on the page.
  2. **A pass page stops showing the reason once the plan is over.**
  3. **A member can set hard limits, and the server holds them:** who they're willing to be paired with or introduced to (for example, women only), how far they'll travel, whether alcohol is fine, and what they'll spend. Matching checks them in SQL, the way it checks blocks. The agent can't override one, and no member or host ever sees another's.

## Why it matters

"Fit, not facts" protects a member from other members and from hosts. It says nothing about the people near their phone. A pass arrives as a text, and a text shows on a lock screen. "You said you wanted a sober queer hiking group" tells whoever glances at the phone two things the member told only overlap. The better overlap gets at using a member's own words, the worse this gets.

Limits are the second gap. v1 introduces strangers one-to-one from a member's first day ([0024](0024-introductions-both-say-yes.md)), and no doc gives a member a way to say who they will and won't be paired with. A limit kept only in the agent's notes is a suggestion to a model. [0018](0018-safety-before-launch.md) already decided that blocks are checked in SQL, never only in the prompt; a limit is the same kind of promise.

## Options considered

**Sensitive words:**

- **Neutral in the text, full on the pass page** (chosen). The reason keeps its force for the member who taps through, and the lock screen shows nothing private.
- **Never use sensitive words in a reason at all.** Simpler, with nothing to tell apart. But a member who asked for a sober hiking group gets a pass that can't say why it fits.
- **No rule** (today). The reason is whatever fits best.

**Limits:**

- **Named limits, stored as fields, checked in SQL** (chosen). A short fixed list, so each one can be tested.
- **The same without a limit by gender,** so overlap never asks how a member describes themselves. Not chosen: it leaves out the limit most likely to decide whether someone feels safe being paired.
- **Left to the agent,** reading the member's summary. Nothing to build, and nothing that can be relied on.
- **None in v1.** Members who need a limit to feel safe don't sign up, or sign up and leave after one bad pairing.

## Evidence

- A pass reason "uses only that member's own words and facts about the plan". [V], rule 1 and [0006](0006-one-pass-for-everything.md). Nothing limits which words.
- That phones show a text's opening on the lock screen by default: [I], common behaviour, not checked per device.
- Matching and introductions "check blocks in SQL, never only in the prompt". [V], [0018](0018-safety-before-launch.md).
- No decision, design or research note mentions a pairing preference. [V], searched on 2026-11-11 ([research 15](../../research/15-product-review.md)).
- Ditto asks for gender at sign-up; Timeleft's safety page doesn't mention gender balance. [V] and [V], as each describes itself, in [research 14](../../research/14-instinct-and-ditto.md) and [08](../../research/08-friend-apps-and-safety.md).
- Whether BC PIPA treats these categories, or a stated limit, differently from other personal information: [?], not researched.
- How many members would set a limit: [?]. The pilot will show.
- The owner's choice on 2026-11-11: both parts, after an example (a member who said "eight months sober and looking for queer-friendly people to hike with").

## Consequences

- **"Fit, not facts" gains a line:** not to other members, not to hosts, and not to whoever is near the phone.
- **`queue_pass` takes two reasons,** one for the text and one for the page. The server checks the text's reason against a word list, and during the pilot a person sees both when approving.
- **The rule checks and the golden set in [0026](0026-evals-and-cost-cap.md) gain cases:** a member whose words include each sensitive kind, and a pairing that a limit forbids.
- **A word list misses things.** It is a floor. The person approving is the second check, and the list grows from what they catch.
- **To honour "women only", overlap has to know who is a woman.** It asks with an optional question, asked only when a member turns on pairing or introductions. A member who doesn't answer is never matched to someone with that limit, and is told so.
- **Limits live in Postgres,** because matching reads them across members ([0010](0010-storage-hybrid.md)), so they stay in Canada. They are added by migration ([0017](0017-migrations-dbmate.md)) and deleted with the member ([0021](0021-member-deletion.md)).
- **Sign-up gains the limits,** as plain questions (round 2 of [design 0003](../design/0003-member-journey.md)), and a member can change one by text at any time. A change by text applies at once ([0020](0020-reply-handling.md): a clear reply about yourself).
- **A limit narrows who a member can be matched with.** In a small pilot some members will hear less often, and the honest reply is to say so.
- **The pass page hides the reason after the plan,** and still shows the plan's facts.
- **The relayed thread isn't covered.** What a member chooses to text another member is theirs to say ([0022](0022-find-events-and-stay-in-the-chat.md)).
- `docs/architecture.md`'s rules and `CLAUDE.md`'s rule 1 were updated on acceptance.
