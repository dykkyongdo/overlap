# 08 How friend-meeting products handle safety, and what they do (November 2026)

- **Date:** 2026-11-10
- **Question:** How do Bumble BFF, Timeleft, 222 and similar products keep people safe when strangers meet, and what can overlap copy?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open. Most material is the companies' own pages, so it describes what they claim, not what works.

## The products

| | Format | Meets how | Safety they describe | Label |
| --- | --- | --- | --- | --- |
| **Bumble For Friends (BFF)** | Profiles and swiping, 1:1 or groups | Two people arrange it themselves | Selfie verification for every match; optional ID verification; can ask a match to re-verify or the chat ends; AI spam and image filters | [S] [Bumble Safety Handbook 2026](https://bumbcdn.com/i/big/documents/bumble/safety_handbook_2026_v4.pdf) |
| **Timeleft** | Weekly dinner with ~6 strangers matched by a quiz, in Vancouver among 6 Canadian cities | Restaurant revealed the morning of; little shown about the others beforehand | See below | [V] [safety framework](https://timeleft.com/blog/safety-framework/), [S] [Globe and Mail](https://arc-dev.theglobeandmail.com/canada/article-timeleft-app-dinner-strangers) |
| **222** | Quiz plus ML, invite cards to paired outings (dinner + comedy) | No in-app messaging; people invite each other after meeting. A ~$17 curation fee; venues pay to partner | Longer intake; can decline a member for an event. No public safety documentation found | [S] [Fast Company](https://fastcompany.com/91356813/222-aims-to-end-loneliness-by-engineering-chance), [dot.la](https://dot.la/tag/222) |
| **Zest** | Restaurant concierge by text, joins group chats, runs votes, books | | Not covered | [V] in [note 05](05-agents-booking-and-payments.md) |

**Timeleft's safety mechanisms** [V, as Timeleft describes them]:

- Every venue is vetted; "well-chosen, well-staffed location".
- Groups of about six, a structured format with conversation prompts. No contact details exchanged beforehand and no one-on-one blind meetings.
- Safety tips before, during and after; you can leave at any time.
- **If you report someone, "you'll never be placed with them again."**
- Reports are classified into 9 harm categories, each routed to a set response. AI reads reported messages in context, with human oversight.
- Graduated enforcement: about 80% of actions are corrective warnings; bans for repeat or serious violations; the most serious get no warning. A 30-day appeal on bans.
- Crisis, law-enforcement and welfare-emergency protocols; a dedicated Trust & Safety team.
- Not mentioned: identity verification, check-ins, gender balance, special handling for first-timers.

The general weakness of BFF is also the reason overlap exists: matches "often stall after the first message" because nothing gives them a reason to meet [S] ([Timeleft's own comparison](https://timeleft.com/blog/timeleft-vs-bumble-bff/), so biased).

## What overlap can take from this [I]

[0018](../docs/decisions/0018-safety-before-launch.md) already has 18+, REPORT and BLOCK, and public first meetings. Worth adding to the safety design, cheapest first:

1. **A report also blocks.** As at Timeleft: once A reports B, the matcher never puts them in the same plan or intro again, even before a person reviews the report. That's one rule in the shared matching code.
2. **Groups before one-to-one.** Every product that meets strangers in person leads with groups (Timeleft 6, 222 small groups); 1:1 is Bumble's format, and Bumble needs verification for it. overlap's "friend to go with" is safer as "walk in together to a public event" than "meet one person". 1:1 introductions could wait until a member has been to one group plan.
3. **Report categories.** A short fixed list (made me uncomfortable, harassment, didn't show, felt unsafe, other) lets the reviewer queue sort by severity and gives the pilot data.
4. **Graduated actions** written down: note, warning, pause, removal, with "felt unsafe" going straight to a person the same day.
5. **The day-after question doubles as a safety check.** "How did it go?" already goes to everyone; a reply like "not great" or "uncomfortable" should route to review ([0020](../docs/decisions/0020-reply-handling.md) already sends sensitive replies to a person).
6. **Verification** (selfie or ID) is the expensive step. Park it unless 1:1 introductions or dating come in ([backlog](backlog.md#dating)).

## Fed into

- [0018](../docs/decisions/0018-safety-before-launch.md): report-means-never-matched-again, report categories, groups before 1:1.
- [0002](../docs/decisions/0002-audience-and-v1-scope.md): order of the kinds (groups and "go with" before "friends" 1:1).
