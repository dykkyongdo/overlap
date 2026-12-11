# 0003 design: what a member sees, step by step

- **Status:** Proposed build plan. Nothing here is built. Rounds 0 to 2 are settled; round 3 is waiting for the owner's reaction.
- **Date:** 2026-11-10
- **Builds on:** Accepted decisions [0002](../decisions/0002-audience-and-v1-scope.md) (who it's for), [0004](../decisions/0004-two-way-agent.md) (two-way agent), [0005](../decisions/0005-channel-sms-and-web.md) (SMS and web, no native app in v1), [0006](../decisions/0006-one-pass-for-everything.md) (one pass), [0018](../decisions/0018-safety-before-launch.md), [0022](../decisions/0022-find-events-and-stay-in-the-chat.md), [0023](../decisions/0023-texting-in-canada.md), [0024](../decisions/0024-introductions-both-say-yes.md). The stories come from [design 0001](0001-ask-get-a-pass-go.md) (Sam's run) and [design 0002](0002-find-coordinate-book.md) (Sam and Priya).
- **Labels:** **[V]** verified at the source, **[S]** secondhand, **[I]** our inference, **[?]** unverified.

**Changed since rounds 1 and 2 were settled** (2026-12-02): the first lines lead with asking ([0035](../decisions/0035-an-ai-social-agent-asking-first.md); the sign-up page's are changed in [design 0005](0005-finding.md), F4), sign-up will end with a button that opens Messages once iMessage is built ([0032](../decisions/0032-imessage-first.md)), and hosting (round 6) follows [0037](../decisions/0037-hosting-overlap-runs-the-plan.md).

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
| 2 | Sign-up | [`02-sign-up.html`](mockups/02-sign-up.html) | Settled 2026-11-11 |
| 3 | The texts | [`03-texts.html`](mockups/03-texts.html) | Drawn, waiting for the owner |
| 4 | The pass page | | Not started |
| 5 | Going together | | Not started |
| 6 | Hosting | [design 0006](0006-hosting.md) | Proposed build plan |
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

## Round 2: sign-up

**What it's for.** Turn "what are you into?" into a member overlap can text: their words, when they're free, whether they want people as well as plans, their hard limits, a number, and the two consents the law and the safety decision ask for.

**Where to see it.** [`mockups/02-sign-up.html`](mockups/02-sign-up.html) (the page itself; the form works and nothing is sent), and the frames named "Round 2 / …" in the [Figma file](https://www.figma.com/design/CooSjatjUTXRVy9vfliH62?node-id=16-2).

**The page.** One page, five questions, with "Your agent's notes" filling in beside them (below them on a phone). It keeps the MVP's "Meet your agent" idea and drops its interest chips: the member's own words come first.

| # | Question | Answer | Where it comes from |
| --- | --- | --- | --- |
| 1 | What are you into? | Free text, carried over from the landing page's sentence | [0002](../decisions/0002-audience-and-v1-scope.md), [0006](../decisions/0006-one-pass-for-everything.md): the reason is built from these words |
| 2 | When are you usually free? | Four chips, any number | MVP sign-up |
| 3 | I'll look for plans and groups. Want people too? | "Someone to go with" and "An introduction", each on or off. If either is on: who they're happy to be paired with, and an optional "And you?" | [0024](../decisions/0024-introductions-both-say-yes.md); [0030](../decisions/0030-sensitive-words-and-hard-limits.md): the question is optional, asked only when pairing is on, and the page says what skipping it means |
| 4 | Anything I should never send you? | Hard limits: how far, plans with drinks, what it costs | [0030](../decisions/0030-sensitive-words-and-hard-limits.md), including "a tight limit means you may hear from me less often" |
| 5 | What should I call you, and where do I text you? | First name, mobile number, two boxes: "I'm 18 or older" and the consent to be texted. Neither is ticked for the member | [0018](../decisions/0018-safety-before-launch.md), [0023](../decisions/0023-texting-in-canada.md); "I only text in English" from [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) |

**The consent wording, as recorded with the member ([0023](../decisions/0023-texting-in-canada.md)).** "Text me at this number. overlap will send me passes, two a week at most, and answers when I text it. Message and data rates may apply. I can reply STOP at any time." A lawyer hasn't read it. [?]

**After the button: two texts.** The page changes to "Check your phone, Sam" with the thread and what happens next.

| Text | Words | Length |
| --- | --- | --- |
| Confirm | `overlap: Hi Sam, this is your agent. Reply YES to confirm this is your number. Reply STOP to stop.` | 98 plain characters, one segment [V] counted |
| Welcome, before launch | `You're in, Sam. Vancouver isn't open yet. I'll text you the day it is. After that, passes come Tuesdays around 6pm, two a week at most. Text me any time.` | 153 plain characters, one segment [V] counted |

The welcome says when passes come (Tuesday at about 6 pm, [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md)) and carries no stop line, because it answers the member's own YES ([0023](../decisions/0023-texting-in-canada.md)).

**Checked.**

- The page in headless Chrome at 390 and 1280 wide, both screens. [V]
- The script end to end: fill the form, submit, reply YES; the notes and the name follow. [V]
- Not checked: a real phone, keyboard order, a screen reader. [?]
- The Figma frames were imported before one fix (the rule above each question ran through its label) and the two phone frames came in 1280 wide. Figma's tool limit for the plan was reached, so they are not yet corrected or looked at. The HTML is the reference.

**Placeholders.** The limit values (5 km, $20, $50) and the four time slots are first guesses [I]. "Terms" and "Privacy page" lead nowhere yet.

**Settled (2026-11-11).** The owner looked at each question beside its screenshot and said it looks good, so all five stand as drawn and recommended.

1. **How is the number confirmed?** *Recommended: reply YES to the first text* (drawn). It proves the number is theirs and gives consent a second record from the phone itself, with no code screen to build. The cost is one more step, and some people won't reply. The alternatives are a 6-digit code typed into the page, or no check, which lets anyone sign up someone else's number.
2. **Which pairing limits are offered?** [0030](../decisions/0030-sensitive-words-and-hard-limits.md) gives "women only" as the example. *Recommended: Anyone, Women only, Men only,* with the optional "And you?" offering Woman, Man, Non-binary, Rather not say (drawn). A non-binary member can then only be paired with "Anyone". The alternative is "Women only" as the single limit, which is simpler and covers the safety case the decision was written for.
3. **Are limits asked at sign-up or later?** *Recommended: at sign-up, with defaults already chosen* (drawn), as 0030 says. It makes the page longer. The alternative is to ask only question 3 here and take the rest by text when they first matter.
4. **Chips for interests?** *Recommended: no, words only* (drawn). The reason sentence needs the member's words, and chips invite a tap instead of a sentence. The cost is a blank box for people who don't know what to write; the hint under it is the only help.
5. **Do the people who sign up before launch get anything before Vancouver opens?** *Recommended: nothing* (drawn): one text the day it opens. Calm, and it promises nothing we may not keep.

**Found while drawing.** The landing page's sample conversation still says "On it. I'll text you when I find something that fits." [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) changes that first reply to one that says when. Round 3 (the texts) settles the new words and the landing page takes them.

## Round 3: the texts

**What it's for.** Settle the words of every text a member gets between asking and stopping. Texts arrive in the member's own Messages app, so there is no screen to design: the words are the design.

**Where to see it.** [`mockups/03-texts.html`](mockups/03-texts.html): six short threads. Under each of overlap's texts the page counts its length and names the rule it follows. In the first thread you can pick Sam's answer. **Not in Figma yet:** the Figma tool limit on the Starter plan was still reached on 2026-11-11.

**The six threads.**

| # | Thread | What it shows | Where it comes from |
| --- | --- | --- | --- |
| 1 | You ask, and something's ready | The option goes out at once; yes; the day-before reminder as a question; or "not this week" | [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) item 2; design 0001 §8; [0025](../decisions/0025-the-number-that-matters.md) |
| 2 | You ask, and nothing's ready | The first reply says when ("by 5pm today"); the option later; "bit pricey" changes what they hear | [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md) item 3; [0020](../decisions/0020-reply-handling.md) |
| 3 | It texts first | The Tuesday pass: names overlap, says how to stop, "4 are in"; then the text after a tap on the pass page | [0023](../decisions/0023-texting-in-canada.md), [0029](../decisions/0029-weekly-rhythm-and-plan-approval.md), [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) items 1 and 3 |
| 4 | Something private | A sober member, a hike called "Sober Summits": neither is in the text | [0030](../decisions/0030-sensitive-words-and-hard-limits.md) |
| 5 | You've gone quiet | "Still want these?" once after three unanswered; any reply starts them again | [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) item 2 |
| 6 | Stopping, and other languages | "please stop texting me"; a text in Spanish | [0023](../decisions/0023-texting-in-canada.md), [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) item 4 |

**The texts.** All plain characters, all one segment. [V] counted by the page's script in Chrome.

| Text | Words | Characters |
| --- | --- | --- |
| Option, asked for | `Found one. Thu 6pm, 5k + coffee at Kits Beach, an easy pace. Want in? overlap.example/p/k7x2` | 92 |
| You're in | `You're in. See you Thu 6pm at Kits pool steps. I'll check in the day before.` | 76 |
| Reminder | `Still on for tomorrow 6pm, 5k + coffee? Meet at Kits pool steps.` | 64 |
| No | `No worries. I'll keep looking.` | 30 |
| First reply, nothing ready | `Nothing ready to send yet. I'm checking a few, and you'll hear from me by 5pm today.` | 84 |
| Option, later | `Sat 10am, wheel-throwing for beginners at a studio in Mount Pleasant, $45. You said beginner pottery. Want in? overlap.example/p/m3q8` | 133 |
| A changed preference | `Got it. I'll look for cheaper ones.` | 35 |
| Unasked pass, with a count | `overlap: Thu 6pm, 5k + coffee at Kits Beach. You said you wanted an easy evening run crew. 4 are in. Want in? overlap.example/p/k7x2 Reply STOP to stop.` | 152 |
| After a tap on the pass page | `You're in for Thu 6pm at Kits pool steps. Not you, or changed your mind? Just reply.` | 84 |
| Unasked pass, sensitive reason | `overlap: Sat 10am, an easy group hike at Lynn Canyon. It fits what you told me you're looking for. Want in? overlap.example/p/h4d9 Reply STOP to stop.` | 150 |
| Still want these? | `overlap: Still want these? You haven't answered the last three, so I'll pause until you say. Reply STOP to stop.` | 112 |
| Passes back on | `Good to hear. Back on Tuesday.` | 30 |
| Stopped | `Okay, I'll stop texting you. Text START if you ever want me back.` | 65 |
| Another language | `Sorry, I only work in English for now. Text me in English and I'll look.` | 72 |

**Not in this round.** The texts of a relayed thread and introductions (round 5), hosting (round 6), "How was it?" and the "felt unsafe" reply (round 7).

**Checked.**

- The page in headless Chrome at 390 and 1280 wide. [V]
- Every text is plain characters and one segment. [V]
- Not checked: picking Sam's other answer by hand, a real phone, a screen reader. [?]

**Open questions for the owner.** Each is drawn as recommended.

1. **The closing line on an unasked text.** [0023](../decisions/0023-texting-in-canada.md) gives "such as `overlap. STOP to stop texts`" at the end. *Recommended: `overlap:` at the start and `Reply STOP to stop.` at the end* (drawn, and the same as rounds 0 to 2). The name comes first, where a lock screen shows it. It costs about 9 characters more.
2. **When does the person approving look?** 0029 says twice a day and names no times. The first reply promises one. *Recommended: noon and 5 pm,* so a morning question is answered by lunch and an afternoon one by 5 pm. The alternative is 9 am and 5 pm, which is easier on the owner and slower for the member.
3. **What does "a tap is the answer" mean?** [0031](../decisions/0031-pass-rules-tap-ignored-counts-english.md) says a tap on the pass link is the member's answer. *Drawn as: tapping "I'm in" on the pass page,* not merely opening the link, because opening a link to read it shouldn't sign anyone up. If the decision meant opening the link, thread 3 changes.
4. **How does the count read?** *Recommended: "4 are in."* (drawn). "4 from overlap are in", the decision's example, is clearer but pushes this pass to 166 characters and a second segment.
5. **Does the landing page's sample conversation change?** *Recommended: yes,* to thread 1's words ("Found one. …"), since "On it. I'll text you when I find something that fits" no longer matches 0029. Not changed yet.

**Found while drawing.** The comment at the top of `packages/shared/src/copy.ts` still says how to stop is said once and never "in every text", and `passOffer` has no `overlap:` or stop line. [0023](../decisions/0023-texting-in-canada.md) replaced that. The code follows when these words are settled.

**Ships as:** to be set once the build slices for `packages/web` are known.
