# 14 How Instinct and Ditto are designed (November 2026)

- **Date:** 2026-11-10
- **Question:** How did Instinct build and design its personal agent, and how does Ditto's dating agent work? What should overlap copy or avoid?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open. Pages were read through a fetch tool that summarises, so only text in quotation marks is verbatim. **Neither company has published how its system is built.** Almost everything below is the company's own description or press coverage of it.

## Short answer

- **Instinct** is a general assistant that acts for one person: it uses a computer and a phone the way a person would, on that person's accounts. It grew very fast and its trouble has all been about consent: acting without asking, keeping data after access was removed, and terms that bind the user to what the agent does.
- **Ditto** is the closest product to overlap found so far: no app, a text thread, one match a week at a fixed time, and the date already planned. It is dating, on campuses only, and the school email does the work of identity and safety.
- For overlap [I]: copy Ditto's rhythm and its "the plan is already made" step; copy Instinct's group-chat separation; treat Instinct's incidents as the list of things overlap's server checks must make impossible.

## Instinct

### What it is

- Built by Spear Street Technology in San Francisco, led by Noah Shinn, described as a 23-year-old former research scientist at Sierra [S] (search summary of reviews).
- Launched invite-only in August 2026; "doesn't have a mobile app yet"; about 14 people [S] ([TechCrunch, 2026-09-28](https://techcrunch.com/2026/09/28/viral-ai-agent-instinct-raises-1b-series-c-at-a-10b-valuation/), [CellCog explainer](https://cellcog.ai/blog/what-is-instinct-ai/)).
- Raised $250M at $2.5B in August and $1B at $10B on 2026-09-28 from Sequoia, Benchmark and Coatue. "The startup has also not shared its user numbers or any growth metrics" [V] (TechCrunch). The Information reported over 100,000 users in mid-September [S].
- Free during the beta, with no price announced [S].

### How it is designed

| Part | What is reported | Label |
| --- | --- | --- |
| Interface | Text or call it. The founder: "there are no new interfaces. It's trained to use a phone and a computer. You can text or call it." Channels are iMessage, WhatsApp, SMS, email and voice | [S] CellCog, quoting the company site |
| Acting | It uses "its own phone number and computer" to do tasks. Reviews describe "a persistent cloud computer with browser access and cached credentials for connected services" that "keeps working between your messages" | [V] TechCrunch; [S] [AlphaMatch review](https://www.alphamatch.ai/blog/instinct-ai-personal-assistant-review-2026) |
| Why a computer, not APIs | It operates sites as a person would, so it can act where no API exists. Reviewers found it stuck on phone-only apps, brittle checkouts, CAPTCHAs and two-factor prompts | [S] |
| Connected data | Email, messages, calendar, screen, audio, location and devices, which it indexes for search | [S] |
| Its own identity | Each assistant has its own email address since September, used to sign up for services and chase replies. Since 2026-09-11 it completes six-digit authenticator logins itself | [S] |
| Phone calls | "Concierge" calls businesses that have no online booking (mid-September) | [V] TechCrunch |
| Money | A Stripe "Link balance": a spending budget with per-purchase limits (2026-10-26) | [S] |
| Partner routes | Zocdoc through its MCP server for booking appointments; customer-service agents from Sierra and Decagon | [S] |
| Proactive | Follows up on dropped threads and texts or calls first. "Selections", unasked partner picks, drew objections | [S] |
| Model | Not named. The founder claims a system that "scans and verifies every token" for made-up content; not verified | [S] |

### Group chats

From TechCrunch's report of the launch [V] ([2026-10-05](https://techcrunch.com/2026/10/05/instinct-brings-its-ai-agent-to-group-chats-even-for-friends-without-an-account/)):

- "A new Instinct joins and works for the whole group." It is a separate agent, cut off from every member's personal account.
- A member's personal agent "will ask permission before connecting with the group's Instinct agent", and "will always ask the user's permission before sharing information or taking any action."
- Members choose which groups they trust and can take that back.
- If someone new joins, replies waiting from a personal agent are held, not shared.
- It works for friends who have no Instinct account.

### What went wrong

All from August and September 2026 [S] ([Startup Fortune](https://startupfortune.com/instincts-ai-assistant-grabbed-user-data-rights-then-raised-250-million/), CellCog):

- **An email sent without approval** (Katie Jacobs Stanton).
- **Access that outlived removal:** inbox summaries kept coming after Google access was revoked (Claire Vo); indexed Gmail couldn't be deleted until a tool was added (Peter Yang).
- **A prompt-injection phishing test worked** (Alex Cohen).
- **Terms:** a "perpetual and irrevocable" licence over users' content, revised 2026-08-26, and a clause letting it act "as your agent to enter into agreements, commitments or transactions on your behalf". The terms also say "we make no representation or warranty that such safeguards will prevent unintended or erroneous Actions."
- A user said it described someone else's financial document; the founder said nothing leaked and it had made up a name.

## Ditto

### What it is

- An AI matchmaker for college students, by Allen Wang and Eric Liu, who left UC Berkeley. San Francisco, 12 full-time staff [V] ([TechCrunch, 2026-08-06](https://techcrunch.com/2026/08/06/gen-z-dating-apps-like-ditto-ditch-swiping-in-favor-of-ai-matchmaking/)).
- $9.2M seed led by Peak XV, with Gradient and Scribble (February 2026) [V] TechCrunch.
- Free. Being considered: $15–20 per successful date, or 10–15% from the venue [S] ([KTVU](https://www.ktvu.com/news/uc-berkeley-dropouts-launch-dating-service-kill-tinder-ai)).

### How it works

| Step | What happens | Label |
| --- | --- | --- |
| Join | Text an iMessage number with a code. A chatbot introduces itself as Ditto, "a dating initiative built by college students who get it." | [V] TechCrunch |
| Onboarding | All by text: name, gender, birth date, then personality, interests and preferences. Some send photos of celebrity crushes to show their type | [V] TechCrunch |
| Deadline | "Submit your preferences by Tuesday 11:59 PM." | [V] [Ditto's site](https://tryditto.com/) |
| The match | One a week: "Check your iMessage at 7pm" on Wednesday | [V] site |
| What you see | "a poster with their photos and a short explanation of why you'd be a great pair." | [V] site |
| Accepting | No accept button is described. Each fills in a scheduler; "After both of you fill it out, we'll arrange the date time, place." | [V] site |
| The date | Ditto picks the place: "Coffee dates on campus", "carefully selected on-campus spots", plus a few tips | [V] site |
| No chat first | The two can't message each other before they meet | [S] KTVU |
| Afterwards | "We'll collect more feedback about the date", used for the next match | [V] TechCrunch |
| Cancelling | "please cancel by texting your match asap to prevent being banned from future experiences." | [V] site |
| Who can join | 18+, verified by a school email; matches are "Verified students at your school only." | [V] site |

### Matching

- Matches on what interests say about a person, not on shared interests. Wang: "chemistry is actually predictable with the right signals." [V] TechCrunch
- It reads photos as well as text, and uses AI to run simulated interactions between two people [S] KTVU. No description of the models or method has been published [?].

### Growth and numbers

- **Crush emails:** a user gives a crush's details, and that person gets an anonymous email such as "Eliza, a real student in journalism has a crush on you." They must sign up to see who. One recipient said "it went into my spam." [V] ([Daily Trojan, 2026-09-29](https://dailytrojan.com/2026/09/29/someone-has-a-crush-on-you-ditto-dating-spreads-across-campus/))
- All figures are the company's own: 150,000 signups and "about 20% of matches" leading to a date (August, TechCrunch); over 200,000 signups on 20 to 25 campuses (September, Daily Trojan); "80,000+ dates arranged" and "70% of the users now get their first date within 2 days of signing up" (site). An earlier report gave 25,000 users with 69% matched (KTVU). They don't reconcile, and what counts as a date isn't defined [S].
- Planned next: professional networking, mentors and co-founders, sports partners [V] Daily Trojan. That moves toward overlap's ground.

## How each handles unsubscribing and its number

| | Instinct | Ditto | Label |
| --- | --- | --- | --- |
| Where the opt-out is stated | In its SMS terms: "Reply STOP to cancel and stop receiving text messages from Instinct." "Reply START to resume receiving messages." | In its privacy policy: "You may opt out at any time by replying STOP to any text message from us." | [V] [Instinct SMS terms](https://instinct.com/legal/sms-terms.html), [Ditto privacy](https://tryditto.com/legal/privacy) |
| A line in every message? | Not promised | Not promised | [V] |
| What the SMS programme covers | Sign-in codes, one welcome text, waitlist updates and tips. The agent's own conversation isn't described there | "Service-related messages, account or signup assistance, match-related communications" | [V] |
| Number type | Not published | Not published; described only as "a certain iMessage number" | [?] |
| Main channel | iMessage, WhatsApp, SMS | iMessage | [S] |

- Neither one's actual messages were seen, so whether a STOP line appears in them is unknown [?].
- Both are US companies under US rules (the TCPA and carrier guidelines), which ask for opt-out instructions at opt-in and on request, not in every message [S, from memory, not re-checked]. CASL asks for an unsubscribe in each commercial message ([note 13](13-open-questions-checked.md)).
- Both lean on iMessage and WhatsApp, where a text isn't carrier SMS and isn't filtered the way Canadian carriers filter app-sent SMS ([note 06](06-sms-in-canada.md)). Their number choice says little about overlap's.

**For overlap** [I]: neither is a model here. Their practice (say it once, in the terms) is what [design 0001](../docs/design/0001-ask-get-a-pass-go.md) §6 does today ("said once, in the welcome text"), and notes [06](06-sms-in-canada.md) and [13](13-open-questions-checked.md) argue against it, because overlap texts Canadians over SMS.

## What this means for overlap [I]

**Worth copying**

- **A fixed moment.** Ditto's Wednesday 7 pm makes a text thread feel like an event and gives the pool time to fill. overlap sends passes whenever a plan fits; a weekly rhythm for unasked passes is worth testing against that.
- **The plan arrives finished.** Ditto's 20% match-to-date rate, if true, comes with time and place already chosen. This supports step 3 of [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md): the back-and-forth is where plans die.
- **A scheduler instead of a chat.** Two people each pick times on a page and never message each other. That is a cheaper form of 0022's relayed thread and shows no numbers.
- **A separate agent for the group.** Instinct's group agent can't see anyone's private account, and private answers are held when membership changes. overlap's relayed thread should be its own workflow with its own state, never a member's agent speaking in two places.
- **A spending limit as a server rule**, when payments arrive.

**Worth avoiding**

- **Naming a non-member to pull them in.** Ditto's crush emails send a commercial message to someone who never signed up, using details a third party supplied. That breaks fit-not-facts and very likely CASL's consent rule ([note 13](13-open-questions-checked.md)).
- **Acting first.** Every Instinct incident is the agent doing something the person hadn't agreed to. overlap's rule in [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md), that anything committing a member waits for that member's own yes, is the right one and should be a server check, not a prompt instruction.
- **Removal that doesn't remove.** "Disconnect" has to mean stopped and deleted, which matters for the calendar connector in 0022 and for [0021](../docs/decisions/0021-member-deletion.md).
- **Showing photos.** Ditto's poster shows the other person's photos. overlap shares a first name and a meeting point only.

**Where overlap differs**

- Ditto's safety rests on a closed pool: one campus, a school email, on-campus cafés. overlap has an open city. That is the argument for groups before one-to-one ([note 08](08-friend-apps-and-safety.md)) and for a person approving introductions.
- Ditto runs on iMessage, which gives it the poster image and a blue bubble. overlap is on SMS; the pass page does that job.
- Instinct holds a person's whole digital life to do anything for them. overlap holds a few sentences and does one thing. That narrowness is the trust case, and worth saying on the landing page.

## Still open

- How either system is built inside: models, memory, how Ditto's simulated interactions work. Nothing is published.
- How Ditto sends iMessage at scale (which provider) [?].
- Whether Ditto has a person reviewing matches [?].
- First-hand use of both: neither was tried. Ditto needs a school email; Instinct is invite-only.

## Fed into

- [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md): the scheduler as an option for step 3, the separate group agent, commitments waiting for a yes.
- [0018](../docs/decisions/0018-safety-before-launch.md): closed pool versus open city.
- [design 0001](../docs/design/0001-ask-get-a-pass-go.md): a weekly rhythm for unasked passes, as a question.
