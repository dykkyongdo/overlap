# 10 How friendships form, who is lonely, and who else is building this (November 2026)

- **Date:** 2026-11-10
- **Question:** What does research say turns strangers into friends, how many people in Vancouver and Canada are lonely, and what similar products exist? What should that change about overlap?
- **Labels:** **[V]** read at the primary source today; **[S]** secondhand; **[I]** our inference; **[?]** open.

## How friendships form

- **Hours together.** Jeffrey Hall (University of Kansas, *Journal of Social and Personal Relationships*, 2018): about 50 hours to go from acquaintance to casual friend (40–60 across two studies), about 90 hours to friend (80–100), more than 200 hours to close friend [V] ([KU](https://news.ku.edu/2018/03/06/study-reveals-number-hours-it-takes-make-friend)).
  - Samples: 355 adults who'd moved in the last six months, and 112 freshmen followed at 2, 4 and 7 weeks after arriving [V].
  - Adults need about twice the hours students do (94 versus 43 to casual friend) [S].
  - **What counts is hanging out**, not working together: "Hours spent working together just don't count as much." [V]
  - People moving up a stage often double or triple their time together within three weeks [V]. Hall's advice: "You can't make people spend time with you, but you can invite them." [V]
- **Repeated exposure.** Seeing the same person again raises liking, most strongly early on: Moreland & Beach (1992), where a stranger attended a class 0, 5, 10 or 15 times; Festinger et al. (1950) on neighbours [S]. Direct evidence for weekly group activities is thinner than popular articles claim [S].

**What this means for overlap** [I]:

- A two-hour event is about 4% of the way to a casual friend. **One plan doesn't make a friend; the same people meeting again does.** That's why the north-star metric (a second plan after the first) is right, and it suggests a sharper one: **a second plan with someone from the first.**
- **Communities are the strongest kind** in [0002](../docs/decisions/0002-audience-and-v1-scope.md) for this reason: a weekly run club gives the repeat contact for free. Matching could favour recurring plans for new members.
- **The day after is the moment to invite again.** The day-after question could ask "want to see any of them again?" and, if two people both say yes, offer them the next plan together (with fit-not-facts kept: first names only). That's Hall's "invite them" done by overlap.
- Unstructured time (dinner, a walk, a games night) counts more than structured tasks [V]; worth weighting in matching.

## Who is lonely

| Where | Finding | Label |
| --- | --- | --- |
| Metro Vancouver, 2017 (Vancouver Foundation *Connect & Engage*, 3,785 people) | 14% lonely often or almost always; **30% of 18–24-year-olds**; 38% in households under $20K. Community participation fell since 2012 | [S] [key findings](https://www.vancouverfoundation.ca/sites/default/files/connect-engage/KeyFindings.pdf), [Global News](https://globalnews.ca/news/3888949/new-report-finds-metro-vancouver-is-a-lonely-place-for-young-people) |
| Canada, 2025 (StatCan) | More than 1 in 10 aged 15+ always or often lonely | [S] [StatCan dataset](https://ouvert.canada.ca/data/dataset/5f294de2-91af-4bc8-9e19-8ae8dc8ef6f4) |
| Canada, 2024 (StatCan, via a summary) | 14.6% overall; highest at 25–34 (17.9%) | [S] |
| Canada, 2025 | Canadians spend less time with friends, especially working-age adults | [S] (Canadian Press) |

The 2017 Vancouver survey is old and no newer edition was found [?]. For a pitch or the landing page, cite StatCan's latest release directly rather than these summaries.

## Similar products

| Product | What it is | Relevance | Label |
| --- | --- | --- | --- |
| **Timeleft** | Dinners with ~6 strangers, weekly; runs in Vancouver | The closest competitor for "meet new people" in Vancouver today. Group, one format, one night | [S] (see [note 08](08-friend-apps-and-safety.md)) |
| **222** | Curated outings for strangers, no in-app chat | Same "no swiping, no profiles, no DMs" stance as overlap's fit-not-facts | [S] |
| **Bumble For Friends** | Swipe for friends | What overlap is the alternative to | [S] |
| **Zest** | Restaurant concierge by text, groups and booking (NYC) | Proof the "stay in the chat" step of [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md) works by text | [V] (note 05) |
| **Instinct** | General AI agent, now in group chats even for friends without an account (Oct 2026), valued at $10B | Coordinates plans among existing friends, not strangers. TechCrunch reported it signing commitments and completing verification codes without asking [S] — a reason for [0022](../docs/decisions/0022-find-events-and-stay-in-the-chat.md)'s "every commitment waits for the member's own yes" | [S] [TechCrunch](https://techcrunch.com/2026/10/05/instinct-brings-its-ai-agent-to-group-chats-even-for-friends-without-an-account/) |
| **Poke** | Texting agent on iMessage, SMS, Telegram; first AI agent on Apple Messages for Business (June 2026); acquired by Cognition | Shows the iMessage route for the "more channels" backlog | [S] [TechCrunch](https://techcrunch.com/2026/04/08/poke-makes-ai-agents-as-easy-as-sending-a-text/) |
| Others in TechCrunch's roundup | Ask Proxy (SMS), Caddy (iMessage/RCS, from $21/month), Ollie and Fambot (family), Maverick (companion), Orbits | General assistants; none found that introduce strangers in a city | [S] [TechCrunch roundup](https://techcrunch.com/2026/10/24/all-the-ai-agents-that-can-live-in-your-text-messages/) |

**No texting agent was found that introduces strangers in a city** (searched 2026-11-10) [S]. overlap's gap is real for now: agents coordinate existing friends; meet-strangers products are apps with one fixed format.

**Corrected 2026-11-11** ([note 15](15-product-review.md)): one was missed. Series makes double opt-in introductions through an AI in iMessage, mostly for professional networking, with some use for friends and dating, and names Boardy as a competitor [S]. overlap's gap is narrower than the line above says: meeting in person, in one city, in groups, with a person checking.

## Fed into

- [architecture](../docs/architecture.md) goals: a possible sharper metric (a second plan with someone from the first).
- [0002](../docs/decisions/0002-audience-and-v1-scope.md): communities and recurring plans first for new members.
- [design 0001](../docs/design/0001-ask-get-a-pass-go.md): the day-after question asking "see them again?".
