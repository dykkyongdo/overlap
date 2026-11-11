# 0003 design: what a member sees, step by step

- **Status:** Proposed build plan. Nothing here is built. Rounds 0 and 1 are settled.
- **Date:** 2026-11-10
- **Builds on:** Accepted decisions [0002](../decisions/0002-audience-and-v1-scope.md) (who it's for), [0004](../decisions/0004-two-way-agent.md) (two-way agent), [0005](../decisions/0005-channel-sms-and-web.md) (SMS and web, no native app in v1), [0006](../decisions/0006-one-pass-for-everything.md) (one pass), [0018](../decisions/0018-safety-before-launch.md), [0022](../decisions/0022-find-events-and-stay-in-the-chat.md), [0023](../decisions/0023-texting-in-canada.md), [0024](../decisions/0024-introductions-both-say-yes.md). The stories come from [design 0001](0001-ask-get-a-pass-go.md) (Sam's run) and [design 0002](0002-find-coordinate-book.md) (Sam and Priya).
- **Labels:** **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

This doc designs every surface a member sees in v1, one step per round. It changes no code. `packages/web` and the texts in `packages/shared/src/copy.ts` are built from it later.

## How a round works

1. One self-contained HTML mockup in [`mockups/`](mockups/), with phone-sized screens and real words.
2. The same screens saved to the Figma file [overlap v1](https://www.figma.com/design/CooSjatjUTXRVy9vfliH62), as frames named by round.
3. A section here: what the step is for, the screens, the words, the rules it obeys, what's open.
4. The owner reacts. The choices are written here, then the next round starts.

| Round | Step | Mockup | Status |
| --- | --- | --- | --- |
| 0 | Pick the look | [`00-directions.html`](mockups/00-directions.html) | Settled: the mix ([0027](../decisions/0027-visual-direction.md), Proposed) |
| 1 | Landing | [`01-landing.html`](mockups/01-landing.html) | Settled 2026-11-11 |
| 2 | Sign-up | | Not started |
| 3 | The texts | | Not started |
| 4 | The pass page | | Not started |
| 5 | Going together | | Not started |
| 6 | Hosting | | Not started |
| 7 | The day after | | Not started |

Admin screens are out of scope: only the owner sees them.

## Round 0: pick the look

**What it's for.** The MVP has one look. Before designing seven steps in it, the owner wanted to see alternatives. A look can't be judged from colour swatches, so each direction is drawn on the same three things: the landing hero, the pass, and a conversation.

**Where to see it.** [`mockups/00-directions.html`](mockups/00-directions.html), and the frames named "Round 0 / …" in the [Figma file](https://www.figma.com/design/CooSjatjUTXRVy9vfliH62?node-id=10-2), one per direction.

**The four.**

| | Direction | The idea | What it says | Watch for [I] |
| --- | --- | --- | --- | --- |
| Baseline | Ticket | Today's look: warm off-white, ink, three overlapping circles, the pass as a ticket with a tear-off stub | A plan is an occasion with your name on it | A ticket can read as a paid event |
| A | Note from a friend | Letter paper, pen-blue ink, a serif voice. The member's own words come back highlighted. The pass is a short note with a postmark | Someone who knows you wrote this | Can feel precious; italic serifs need care at small sizes |
| B | City signal | Wayfinding: signal yellow, black, a typeface drawn from road signs. The pass is a boarding card; "how it works" is a line with four stops | This is how you get around your city | Loud next to rule 7 (calm); can read as a transit agency |
| C | Evening out | Dark and warm, like a lit window. The pass glows in the colours of its hour | Something's on tonight | A dark page suits a 6 pm run better than a 9 am one; morning plans need their own light |

**What's the same in all four, on purpose.**

- The words. Only the look differs.
- The story: Sam asks for a Thursday evening run, gets the 5k + coffee at Kits Beach, says yes (design 0001 §1).
- The pass's reason is one sentence in Sam's own words ([0006](../decisions/0006-one-pass-for-everything.md)).
- The pass text names overlap and says how to stop ([0023](../decisions/0023-texting-in-canada.md)). It is 142 plain characters, one SMS segment. [V] counted
- No reply codes: the pass asks "Want in?" and Sam answers "yes!" (design 0001 §8).

**A limit no look can change.** Texts arrive in the member's own Messages app. overlap can't style them. The conversation screen in the mockup is how overlap's own pages (landing, how it works) would draw a conversation. In real texts, only the words carry the brand. So the look lives in two places: the web pages and the pass page a text links to.

**Placeholders in the mockup.**

- `overlap.example/p/k7x2` stands in for the pass link. The real domain isn't chosen.
- Headline and sub-line are first drafts. Round 1 settles the landing page's words.

**The owner's reaction (2026-11-10).** The baseline is the favourite, B is good too: make a mix.

**The mix: the ticket, with City signal's structure.** It's the first column of the mockup, and [one frame in Figma](https://www.figma.com/design/CooSjatjUTXRVy9vfliH62?node-id=10-2).

| Kept from the ticket | Taken from City signal | Left out of City signal |
| --- | --- | --- |
| Warm off-white and ink; harbour, ochre and plum | A heavier, tighter headline | The yellow blocks |
| The three overlapping circles and the sky that follows the plan's hour | Small sign-style labels in a monospace face (`WHAT`, `WHERE`, `MEET`) | Capitals for headlines and buttons |
| The pass as a ticket, with the perforation and the date stub | The plan's facts in a grid under a hard rule | The barcode and the boarding-card frame |
| The reason as the pass's headline | "How it works" as a line with four stops, one circle colour per stop | Square corners |

Two smaller changes: buttons are rounded rectangles, between the ticket's pills and signal's blocks, and the member's own bubbles are harbour blue.

**Settled (2026-11-10).** The owner said the mix looks good. It's written up as [decision 0027](../decisions/0027-visual-direction.md), **Proposed** until the owner accepts it. Rounds 1 to 7 are drawn in it.

## Round 1: the landing page

**What it's for.** One job: get someone who's never heard of overlap to say what they're into. Second job: let a host find the way in.

**Where to see it.** [`mockups/01-landing.html`](mockups/01-landing.html) (the page itself, responsive), and the frames "Round 1 / Landing desktop" and "Round 1 / Landing phone" in the [Figma file](https://www.figma.com/design/CooSjatjUTXRVy9vfliH62?node-id=13-2).

**The page, top to bottom.**

| Section | What it says | Where it comes from |
| --- | --- | --- |
| Hero | "Say what you're into. Get a text when something fits." No app, no profile, nothing to scroll. Beside it, a sample pass whose buttons work | The bar in [architecture](../architecture.md) §1; [0006](../decisions/0006-one-pass-for-everything.md) |
| How it works | A line with four stops: say what you're into, it looks, a pass arrives, you go. Each stop says who acts | [0004](../decisions/0004-two-way-agent.md), [0006](../decisions/0006-one-pass-for-everything.md) |
| Or just ask | "It's a conversation. Text it any time." Four example texts and what each does, beside Sam's conversation | The four examples in architecture §2 ([0004](../decisions/0004-two-way-agent.md)); design 0001 §1 |
| What it finds | The six kinds v1 matches, in a member's words, not ours | [0002](../decisions/0002-audience-and-v1-scope.md) |
| What it won't do | "It knows a few sentences about you, and does one thing." Six rules: fit not facts, both say yes, calm, a person checks, public first, out is easy | Rules in architecture §2; [0018](../decisions/0018-safety-before-launch.md), [0021](../decisions/0021-member-deletion.md), [0023](../decisions/0023-texting-in-canada.md), [0024](../decisions/0024-introductions-both-say-yes.md); the narrowness argument from [research 14](../../research/14-instinct-and-ditto.md) [I] |
| For hosts | Post once, the right people get a pass. You see first names only | Rule 1; [0002](../decisions/0002-audience-and-v1-scope.md) |
| Start | "What are you into?" and the button into sign-up | Round 2 |

**The six kinds, as the page names them.**

| Decision 0002 | On the page |
| --- | --- |
| Events | Something to do |
| A friend to go with | Someone to go with |
| Communities | A group that meets again |
| Friend groups | A few people who'd click |
| Friends | One person worth meeting |
| Hosting | People for your own plan |

**Dropped from the MVP's landing page, on purpose.**

- The live activity feed and the "9 people going" counts. They were invented numbers, and with no members any number would be.
- The deck of four sample passes. One pass, standing still, shows the object better and keeps the page calm (rule 7).
- The scrolling row of plan types. The six kinds replace it.
- All scroll and entrance motion. The only movement is a button pressing in, and that's off under reduced motion (rule 8).

**Checked.**

- Desktop (1280) and phone (390) layouts, as rendered in Figma. [V]
- Not checked: the live page in a real browser, keyboard order, a screen reader. [?]

**Placeholders.**

- The sample pass link `overlap.example/p/k7x2`.
- "Privacy" and "Terms" lead nowhere yet. "The privacy page has the details" promises a page that must exist before launch.
- The dark strip at the top ("Design draft…") is not part of the page.

**Settled (2026-11-11).** The owner accepted all five recommendations below. The mockup's hero line now reads "It texts first twice a week at most." One line changed with [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md): a person no longer reads every pass, so the rules section says "a person checks every plan and reads every pass overlap sends first." The Figma frames still carry the old two lines.

1. **What the page leads with.** *Recommended: the promise* ("say it once, hear only when it fits"), as drawn, with the six kinds further down. The alternatives are leading with people ("Your people, for the things you love", the MVP's line) or with one kind, such as newcomers to Vancouver. The promise is the only one true of all six kinds.
2. **"While we're starting, a person reads every pass before it's sent."** *Recommended: say it.* It's true (rule 2), it's a trust point, and a member who learns it later would feel misled. The cost: it tells people a person sees their reason sentence.
3. **What the button does before launch.** There's no texting number and no members yet. *Recommended: real sign-up, ending with "you'll hear from me when Vancouver opens"*, not a separate waitlist form. One flow to build, and the people who sign up are the pilot. Round 2 draws whichever is chosen.
4. **"Two texts a week at most."** The rule is 2 *passes* in 7 days, and answers to a member's own question don't count ([0022](../decisions/0022-find-events-and-stay-in-the-chat.md)). *Recommended: keep "two passes a week at most" in the rules section, and change the hero's small line to "It texts first twice a week at most."* The hero line as drawn is slightly wrong.
5. **Is the page too long?** Seven sections. *Recommended: keep all seven for now* and cut after someone outside has read it. First candidate to go: "What it finds", which the hero already implies.

**Ships as:** to be set once the build slices for `packages/web` are known.
